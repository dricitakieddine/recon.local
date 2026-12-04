/**
 * VEYLSINT browser-native keyless OSINT engine.
 *
 * Every request below is a public, CORS-enabled endpoint. The engine is honest:
 * a source that is unavailable produces a system finding, never a fabricated
 * result. Confidence is "verified" only when the value is read directly from
 * the authoritative source; third-party enrichment and manual links are
 * "unverified".
 */
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { md5 } from "./md5";
import type {
  Confidence,
  Finding,
  Investigation,
  SelectorType,
  SourceInfo,
  SourceState,
  SourceStatus,
} from "./types";

export class HttpError extends Error {
  status: number;
  url: string;
  constructor(status: number, url: string) {
    super(`HTTP ${status}`);
    this.status = status;
    this.url = url;
  }
}

type QueryType = SelectorType;

interface RunContext {
  raw: string;
  query: string;
  type: QueryType;
  signal?: AbortSignal;
  emit: (finding: Finding) => void;
}

interface OsintSource extends SourceInfo {
  run: (ctx: RunContext) => Promise<void>;
}

const now = () => new Date().toISOString();

function mk(
  source: string,
  category: string,
  label: string,
  value: string,
  url: string | null,
  confidence: Confidence,
  extra: Partial<Finding> = {}
): Finding {
  return {
    source,
    category,
    label,
    value: value === "" || value === null || value === undefined ? "—" : String(value),
    url,
    confidence,
    fetched_at: now(),
    raw_ref: null,
    ...extra,
  };
}

function note(
  source: string,
  label: string,
  value: string,
  url: string | null = null,
  extra: Partial<Finding> = {}
): Finding {
  return mk(source, "note", label, value, url, "unverified", {
    note: "Context, not a confirmed fact.",
    ...extra,
  });
}

/* ------------------------------------------------------------------ */
/* HTTP + DNS                                                          */
/* ------------------------------------------------------------------ */

interface FetchOptions {
  timeout?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

async function fetchJSON<T>(url: string, options: FetchOptions = {}): Promise<T> {
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort);
  const timer = setTimeout(() => controller.abort(), options.timeout ?? 12000);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", ...(options.headers || {}) },
      signal: controller.signal,
      mode: "cors",
      cache: "no-store",
      credentials: "omit",
    });
    if (!res.ok) throw new HttpError(res.status, url);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort);
  const timer = setTimeout(() => controller.abort(), options.timeout ?? 12000);
  try {
    const res = await fetch(url, {
      headers: { Accept: "text/plain", ...(options.headers || {}) },
      signal: controller.signal,
      mode: "cors",
      cache: "no-store",
      credentials: "omit",
    });
    if (!res.ok) throw new HttpError(res.status, url);
    return await res.text();
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

interface DohAnswer {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

interface DohResponse {
  Status: number;
  Answer?: DohAnswer[];
  Authority?: DohAnswer[];
}

async function doh(name: string, type: string, signal?: AbortSignal): Promise<DohResponse> {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
  return fetchJSON<DohResponse>(url, {
    headers: { Accept: "application/dns-json" },
    signal,
    timeout: 9000,
  });
}

function reverseArpa(ip: string): string {
  if (isIPv4(ip)) return `${ip.split(".").reverse().join(".")}.in-addr.arpa`;
  // IPv6: expand then nibble-reverse.
  const expanded = expandIPv6(ip);
  if (!expanded) return ip;
  return `${expanded.replace(/:/g, "").split("").reverse().join(".")}.ip6.arpa`;
}

function expandIPv6(ip: string): string | null {
  const clean = ip.split("%")[0];
  if (!clean.includes(":")) return null;
  const halves = clean.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  return [...head, ...Array(missing).fill("0"), ...tail]
    .map((h) => h.padStart(4, "0"))
    .join(":");
}

/* ------------------------------------------------------------------ */
/* Selector helpers                                                    */
/* ------------------------------------------------------------------ */

export function isIPv4(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export function isIPv6(value: string): boolean {
  return value.includes(":") && /^[0-9a-f:%.]+$/i.test(value) && value.split(":").length >= 3;
}

export function isDomain(value: string): boolean {
  const clean = value.replace(/^\./, "").replace(/\.$/, "");
  return /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(clean);
}

export function detectSelector(raw: string): SelectorType {
  const value = raw.trim();
  if (!value) return "username";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "email";
  if (isIPv4(value) || isIPv6(value)) return "ip";
  if (/^https?:\/\//i.test(value)) return "url";
  if (/^\+?[\d\s().-]{7,}$/.test(value) && value.replace(/\D/g, "").length >= 7) return "phone";
  if (isDomain(value)) return "domain";
  if (/^[a-z0-9_.-]{2,64}$/i.test(value) && !value.includes(" ")) return "username";
  return "name";
}

export function normalizeQuery(raw: string, type: SelectorType): string {
  const value = raw.trim();
  switch (type) {
    case "email":
      return value.toLowerCase().replace(/^mailto:/i, "");
    case "domain": {
      const noProto = value.replace(/^[a-z]+:\/\//i, "").split("/")[0].split("?")[0];
      return noProto.replace(/^www\./i, "").replace(/\.$/, "").toLowerCase();
    }
    case "ip":
      return value.replace(/^\[|\]$/g, "").trim();
    case "username":
      if (/^https?:\/\//i.test(value)) {
        try {
          const parts = new URL(value).pathname.split("/").filter(Boolean);
          return (parts[parts.length - 1] || value).replace(/^@/, "").toLowerCase();
        } catch {
          return value.replace(/^@/, "").toLowerCase();
        }
      }
      return value.replace(/^@/, "").toLowerCase();
    case "url":
      return /^https?:\/\//i.test(value) ? value : `https://${value}`;
    case "phone":
      return value;
    case "name":
    case "query":
    default:
      return value;
  }
}

export function domainFromSelector(raw: string, type: SelectorType): string | null {
  if (type === "email") {
    const [, domain] = raw.split("@");
    return domain ? domain.toLowerCase() : null;
  }
  if (type === "domain") return normalizeQuery(raw, "domain");
  if (type === "url") {
    try {
      return new URL(normalizeQuery(raw, "url")).hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
      return null;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Source catalog                                                      */
/* ------------------------------------------------------------------ */

export const SOURCES: OsintSource[] = [
  {
    key: "dns",
    name: "DNS records",
    description: "A, AAAA, MX, TXT, NS, CNAME, CAA and SOA records via public DNS-over-HTTPS, plus SPF/DMARC policy.",
    category: "Infrastructure",
    provider: "Cloudflare DNS-over-HTTPS",
    homepage: "https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/",
    types: ["domain", "email", "url"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const domain = domainFromSelector(ctx.raw, ctx.type);
      if (!domain || !isDomain(domain)) {
        ctx.emit(note("DNS", "hostname", "No hostname could be derived from this selector.", null));
        return;
      }
      const recordTypes = ["A", "AAAA", "MX", "TXT", "NS", "CNAME", "CAA", "SOA"];
      const results = await Promise.allSettled(recordTypes.map((t) => doh(domain, t, ctx.signal)));
      const answersByType = new Map<string, DohAnswer[]>();
      results.forEach((result, index) => {
        if (result.status === "fulfilled" && result.value.Answer) {
          answersByType.set(recordTypes[index], result.value.Answer);
        }
      });

      let total = 0;
      const categoryFor = (type: string) =>
        type === "A" || type === "AAAA" ? "network" : type === "MX" ? "mail" : "dns";

      for (const [type, answers] of answersByType) {
        for (const answer of answers) {
          if (!answer.data) continue;
          total++;
          ctx.emit(
            mk(
              "Cloudflare DoH",
              categoryFor(type),
              `${type} record`,
              answer.data,
              `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`,
              "verified"
            )
          );
        }
      }

      const txts = (answersByType.get("TXT") || []).map((a) => a.data.replace(/^"|"$/g, ""));
      for (const txt of txts) {
        if (/^v=spf1/i.test(txt)) {
          ctx.emit(
            mk("Cloudflare DoH", "email-auth", "SPF policy", txt, `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=TXT`, "verified", {
              note: "Sender Policy Framework record published in DNS.",
            })
          );
        }
      }

      try {
        const dmarc = await doh(`_dmarc.${domain}`, "TXT", ctx.signal);
        for (const answer of dmarc.Answer || []) {
          if (/^v=DMARC1/i.test(answer.data.replace(/^"|"$/g, ""))) {
            ctx.emit(
              mk("Cloudflare DoH", "email-auth", "DMARC policy", answer.data.replace(/^"|"$/g, ""), `https://dns.google/resolve?name=_dmarc.${encodeURIComponent(domain)}&type=TXT`, "verified")
            );
          }
        }
      } catch {
        /* DMARC is optional; a missing record is not an engine error. */
      }

      if (total === 0) {
        ctx.emit(note("Cloudflare DoH", "DNS", "No public DNS answers were returned for this hostname.", `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`));
      }
    },
  },
  {
    key: "rdap",
    name: "RDAP / registration",
    description: "Registration data, status, events, nameservers and responsible entities for domains and IP networks.",
    category: "Registration",
    provider: "RDAP.net",
    homepage: "https://www.rdap.net/",
    types: ["domain", "ip", "url"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const target = ctx.type === "url" ? domainFromSelector(ctx.raw, "url") : ctx.query;
      if (!target) return;
      const isIp = ctx.type === "ip" || isIPv4(target) || isIPv6(target);
      const kind = isIp ? "ip" : "domain";
      const url = `https://www.rdap.net/${kind}/${encodeURIComponent(target)}`;
      let data: Record<string, unknown>;
      try {
        data = await fetchJSON<Record<string, unknown>>(url, {
          headers: { Accept: "application/rdap+json" },
          signal: ctx.signal,
          timeout: 12000,
        });
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) {
          ctx.emit(note("RDAP", "registration", "No RDAP record was found for this selector.", url));
          return;
        }
        throw error;
      }

      const push = (label: string, value: unknown, confidence: Confidence = "verified", category = "rdap") => {
        if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) return;
        ctx.emit(mk("RDAP", category, label, String(value), url, confidence));
      };

      push("registered name", data.ldhName || data.unicodeName);
      push("registry handle", data.handle);
      push("object class", data.objectClassName);
      push("status", Array.isArray(data.status) ? (data.status as string[]).join(", ") : data.status);
      push("port 43 WHOIS", data.port43);

      if (Array.isArray(data.events)) {
        for (const event of data.events as Array<Record<string, unknown>>) {
          if (event.eventAction && event.eventDate) push(`event: ${String(event.eventAction)}`, event.eventDate);
        }
      }
      if (Array.isArray(data.nameservers)) {
        for (const ns of data.nameservers as Array<Record<string, unknown>>) {
          const name = ns.ldhName || ns.unicodeName;
          if (name) push("nameserver", String(name).toLowerCase(), "verified", "dns");
        }
      }
      if (Array.isArray(data.entities)) {
        for (const entity of data.entities as Array<Record<string, unknown>>) {
          const roles = Array.isArray(entity.roles) ? (entity.roles as string[]).join(",") : "role?";
          const name = vcardName(entity.vcardArray) || entity.handle;
          if (name) push(`entity (${roles})`, name, "unverified");
        }
      }

      // IP network details
      push("network name", data.name);
      push("network type", data.type);
      push("country", data.country);
      push("start address", data.startAddress);
      push("end address", data.endAddress);
      push("IP version", data.ipVersion);
      if (Array.isArray(data.autnums)) {
        for (const asn of data.autnums as Array<Record<string, unknown>>) {
          push("ASN", asn.handle || asn.name, "unverified");
        }
      }
    },
  },
  {
    key: "wayback",
    name: "Wayback Machine",
    description: "First and most recent public snapshots from the Internet Archive, with direct archive links.",
    category: "Archives",
    provider: "Internet Archive",
    homepage: "https://web.archive.org/",
    types: ["domain", "url"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const target = ctx.type === "url" ? normalizeQuery(ctx.raw, "url") : ctx.query;
      const archiveUrl = `https://web.archive.org/web/*/${target}`;
      let found = false;
      try {
        const available = await fetchJSON<{
          archived_snapshots?: { closest?: { url?: string; timestamp?: string; status?: string } };
        }>(`https://archive.org/wayback/available?url=${encodeURIComponent(target)}`, { signal: ctx.signal, timeout: 12000 });
        const closest = available.archived_snapshots?.closest;
        if (closest?.timestamp) {
          found = true;
          ctx.emit(
            mk("Internet Archive", "archive", "latest snapshot", closest.timestamp, closest.url || archiveUrl, "verified", {
              note: "Latest snapshot reported by the Wayback availability API.",
            })
          );
        }
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) {
          /* no snapshot */
        } else {
          throw error;
        }
      }

      try {
        const cdx = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(target)}&output=json&fl=timestamp,original&filter=statuscode:200`;
        const first = await fetchJSON<string[][]>(`${cdx}&limit=1`, { signal: ctx.signal, timeout: 12000 });
        if (Array.isArray(first) && first.length > 1 && first[1]?.[0]) {
          found = true;
          const ts = first[1][0];
          ctx.emit(mk("Internet Archive", "archive", "first snapshot", ts, `https://web.archive.org/web/${ts}/${target}`, "verified"));
        }
        const last = await fetchJSON<string[][]>(`${cdx}&limit=-1`, { signal: ctx.signal, timeout: 12000 });
        if (Array.isArray(last) && last.length > 1 && last[1]?.[0]) {
          found = true;
          const ts = last[1][0];
          ctx.emit(mk("Internet Archive", "archive", "most recent CDX capture", ts, `https://web.archive.org/web/${ts}/${target}`, "verified"));
        }
      } catch {
        /* CDX is best-effort; availability already covers the common case. */
      }

      if (!found) {
        ctx.emit(note("Internet Archive", "archive", "No archived snapshots were found for this selector.", archiveUrl));
      }
    },
  },
  {
    key: "otx",
    name: "AlienVault OTX",
    description: "Public threat-intelligence pulses, reputation and passive DNS observations for domains, IPs and URLs.",
    category: "Threat intelligence",
    provider: "AlienVault Open Threat Exchange",
    homepage: "https://otx.alienvault.com/",
    types: ["domain", "ip", "url"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const target = ctx.type === "url" ? normalizeQuery(ctx.raw, "url") : ctx.query;
      const kind = ctx.type === "ip" ? (isIPv6(target) ? "IPv6" : "IPv4") : ctx.type === "url" ? "url" : "domain";
      const url = `https://otx.alienvault.com/api/v1/indicators/${kind}/${encodeURIComponent(target)}/general`;
      let data: Record<string, unknown>;
      try {
        data = await fetchJSON<Record<string, unknown>>(url, { signal: ctx.signal, timeout: 12000 });
      } catch (error) {
        if (error instanceof HttpError && (error.status === 404 || error.status === 400)) {
          ctx.emit(note("AlienVault OTX", "threat", "No public OTX record was found for this selector.", url));
          return;
        }
        throw error;
      }

      const pulseInfo = (data.pulse_info || {}) as { count?: number; pulses?: Array<Record<string, unknown>> };
      const count = Number(pulseInfo.count || 0);
      ctx.emit(
        mk("AlienVault OTX", "threat", "public pulses", String(count), url, count > 0 ? "verified" : "unverified", {
          note: "Number of public OTX pulses referencing this indicator. A pulse is community context, not proof of compromise.",
        })
      );
      for (const pulse of (pulseInfo.pulses || []).slice(0, 6)) {
        const name = String(pulse.name || "untitled pulse");
        const tags = Array.isArray(pulse.tags) ? (pulse.tags as string[]).join(", ") : "";
        const created = String(pulse.created || pulse.modified || "");
        ctx.emit(mk("AlienVault OTX", "threat", `pulse: ${name}`, tags || created || "public pulse", String(pulse.url || "https://otx.alienvault.com/"), "unverified"));
      }
      if (data.reputation !== undefined && data.reputation !== null && data.reputation !== 0) {
        ctx.emit(mk("AlienVault OTX", "threat", "reputation", String(data.reputation), url, "unverified"));
      }

      const passive = Array.isArray(data.passive_dns) ? (data.passive_dns as Array<Record<string, unknown>>) : [];
      for (const record of passive.slice(0, 40)) {
        const hostname = record.hostname ? String(record.hostname) : "";
        const address = record.address ? String(record.address) : "";
        const value = hostname && address ? `${hostname} → ${address}` : hostname || address;
        if (!value) continue;
        ctx.emit(
          mk("AlienVault OTX", "passive-dns", `passive DNS${record.record_type ? ` (${String(record.record_type)})` : ""}`, value, url, "unverified", {
            note: "Observed by OTX passive DNS; observation time is not a ownership proof.",
          })
        );
      }
    },
  },
  {
    key: "github",
    name: "GitHub profile",
    description: "Public GitHub profile, account metadata and most recently updated public repositories.",
    category: "Profiles",
    provider: "GitHub REST API",
    homepage: "https://docs.github.com/rest",
    types: ["username"],
    keyless: true,
    browser: true,
    backend: true,
    notes: "Unauthenticated GitHub API: 60 requests/hour per IP.",
    async run(ctx) {
      const username = ctx.query.replace(/^@/, "");
      const profileUrl = `https://api.github.com/users/${encodeURIComponent(username)}`;
      let profile: Record<string, unknown>;
      try {
        profile = await fetchJSON<Record<string, unknown>>(profileUrl, { signal: ctx.signal, timeout: 10000 });
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) {
          ctx.emit(note("GitHub", "profile", `No GitHub user named “${username}”.`, `https://github.com/${encodeURIComponent(username)}`));
          return;
        }
        if (error instanceof HttpError && error.status === 403) {
          ctx.emit(note("GitHub", "rate limit", "GitHub's unauthenticated rate limit was reached. Try again later.", "https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting"));
          return;
        }
        throw error;
      }

      const html = String(profile.html_url || `https://github.com/${username}`);
      const push = (label: string, value: unknown, category = "profile") => {
        if (value === undefined || value === null || value === "") return;
        ctx.emit(mk("GitHub", category, label, String(value), html, "verified"));
      };
      push("login", profile.login);
      push("name", profile.name);
      push("bio", profile.bio);
      push("company", profile.company);
      push("location", profile.location);
      push("blog", profile.blog);
      push("X / Twitter", profile.twitter_username);
      push("public repositories", profile.public_repos, "repository");
      push("followers", profile.followers, "social");
      push("following", profile.following, "social");
      push("account created", profile.created_at);
      push("last updated", profile.updated_at);

      try {
        const repos = await fetchJSON<Array<Record<string, unknown>>>(
          `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=6&sort=updated`,
          { signal: ctx.signal, timeout: 10000 }
        );
        if (Array.isArray(repos)) {
          for (const repo of repos) {
            const name = String(repo.name || "");
            if (!name) continue;
            ctx.emit(
              mk("GitHub", "repository", `repo: ${name}`, String(repo.description || repo.language || "public repository"), String(repo.html_url || html), "verified", {
                note: `${repo.language || "unknown language"} · ★ ${repo.stargazers_count ?? 0} · updated ${repo.updated_at ?? "unknown"}`,
              })
            );
          }
        }
      } catch {
        /* repositories are supplementary */
      }
    },
  },
  {
    key: "github-search",
    name: "GitHub search",
    description: "Public GitHub user search for a username or a person's name.",
    category: "Profiles",
    provider: "GitHub REST API",
    homepage: "https://docs.github.com/rest/search",
    types: ["username", "name"],
    keyless: true,
    browser: true,
    backend: true,
    notes: "Unauthenticated GitHub API: 60 requests/hour per IP.",
    async run(ctx) {
      const q = ctx.type === "name" ? `"${ctx.query}"` : ctx.query;
      let data: { items?: Array<Record<string, unknown>>; total_count?: number };
      try {
        data = await fetchJSON<{ items?: Array<Record<string, unknown>>; total_count?: number }>(
          `https://api.github.com/search/users?q=${encodeURIComponent(q)}&per_page=8`,
          { signal: ctx.signal, timeout: 10000 }
        );
      } catch (error) {
        if (error instanceof HttpError && error.status === 403) {
          ctx.emit(note("GitHub search", "rate limit", "GitHub's unauthenticated rate limit was reached. Try again later.", "https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting"));
          return;
        }
        throw error;
      }
      const items = data.items || [];
      ctx.emit(mk("GitHub search", "profile", "candidates", String(data.total_count ?? items.length), `https://github.com/search?q=${encodeURIComponent(q)}&type=users`, "verified"));
      for (const item of items) {
        ctx.emit(
          mk("GitHub search", "profile-candidate", `candidate: ${String(item.login || "")}`, String(item.html_url || ""), String(item.html_url || "https://github.com"), "unverified", {
            note: "Search match, not an identity confirmation.",
          })
        );
      }
    },
  },
  {
    key: "profiles",
    name: "Profile link matrix",
    description: "Direct verification links across major public networks. VEYLSINT does not assert account existence from these links.",
    category: "Profiles",
    provider: "Curated public profile URLs",
    homepage: "https://github.com/dricitakieddine/veylsint",
    types: ["username"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      const u = encodeURIComponent(ctx.query);
      const sites: Array<[string, string]> = [
        ["X / Twitter", `https://x.com/${u}`],
        ["Instagram", `https://www.instagram.com/${u}/`],
        ["Reddit", `https://www.reddit.com/user/${u}`],
        ["TikTok", `https://www.tiktok.com/@${u}`],
        ["YouTube", `https://www.youtube.com/@${u}`],
        ["Twitch", `https://www.twitch.tv/${u}`],
        ["Medium", `https://medium.com/@${u}`],
        ["Dev.to", `https://dev.to/${u}`],
        ["GitLab", `https://gitlab.com/${u}`],
        ["Bitbucket", `https://bitbucket.org/${u}/`],
        ["Codeberg", `https://codeberg.org/${u}`],
        ["Keybase", `https://keybase.io/${u}`],
        ["Hacker News", `https://news.ycombinator.com/user?id=${u}`],
        ["Mastodon", `https://mastodon.social/@${u}`],
        ["Telegram", `https://t.me/${u}`],
        ["Pinterest", `https://www.pinterest.com/${u}/`],
        ["Steam", `https://steamcommunity.com/id/${u}`],
        ["Behance", `https://www.behance.net/${u}`],
        ["Dribbble", `https://dribbble.com/${u}`],
        ["Kaggle", `https://www.kaggle.com/${u}`],
        ["Docker Hub", `https://hub.docker.com/u/${u}`],
        ["npm", `https://www.npmjs.com/~${u}`],
      ];
      ctx.emit(
        note("VEYLSINT", "manual verification", `${sites.length} public profile links generated. Open each link to verify; a URL existing does not prove ownership.`, null)
      );
      for (const [name, url] of sites) {
        ctx.emit(
          mk("VEYLSINT link matrix", "manual-profile", `check ${name}`, url, url, "unverified", {
            note: "Manual verification link. No existence claim is made.",
          })
        );
      }
    },
  },
  {
    key: "email",
    name: "Email intelligence",
    description: "Email syntax, Gravatar image probe (MD5 computed locally) and provider hints. No credentials are sent anywhere.",
    category: "Email",
    provider: "Gravatar + local parsing",
    homepage: "https://gravatar.com/",
    types: ["email"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const email = ctx.query.toLowerCase();
      const [local, domain] = email.split("@");
      ctx.emit(mk("VEYLSINT", "identity", "normalized email", email, null, "verified"));
      if (local) ctx.emit(mk("VEYLSINT", "identity", "local part", local, null, "verified"));
      if (domain) ctx.emit(mk("VEYLSINT", "identity", "domain", domain, `https://${domain}`, "verified"));

      const hash = md5(email.trim().toLowerCase());
      const gravatarImage = `https://www.gravatar.com/avatar/${hash}?d=404&s=200`;
      const exists = await imageExists(gravatarImage);
      ctx.emit(
        mk("Gravatar", "profile", "Gravatar image", exists ? "found" : "not found", gravatarImage, exists ? "verified" : "unverified", {
          note: exists
            ? "A Gravatar image exists for this address. It may still be a placeholder chosen by the owner."
            : "No Gravatar image was returned. This does not prove the address is unused.",
        })
      );
      ctx.emit(
        mk("Gravatar", "profile", "Gravatar profile", hash, `https://gravatar.com/avatar/${hash}`, exists ? "verified" : "unverified")
      );
      ctx.emit(
        note("VEYLSINT", "email auth", "SPF and DMARC for this address's domain are checked by the DNS source. Select “DNS records” to include them.", null)
      );
    },
  },
  {
    key: "breach",
    name: "Breach intelligence",
    description: "Manual HIBP account lookup and the public HIBP breach catalog. The HIBP API needs a key; VEYLSINT never invents breach hits.",
    category: "Breach",
    provider: "Have I Been Pwned",
    homepage: "https://haveibeenpwned.com/",
    types: ["email"],
    keyless: true,
    browser: true,
    backend: false,
    optionalKey: true,
    notes: "The public HIBP website is keyless; the API key is optional and only needed for automated checks.",
    async run(ctx) {
      const email = encodeURIComponent(ctx.query);
      ctx.emit(
        mk("Have I Been Pwned", "breach", "HIBP account check (manual)", ctx.query, `https://haveibeenpwned.com/account/${email}`, "unverified", {
          note: "Open the link to run the authoritative check. VEYLSINT does not fabricate breach results.",
        })
      );
      ctx.emit(
        mk("Have I Been Pwned", "breach", "public breach catalog", "browse breaches", "https://haveibeenpwned.com/PwnedWebsites", "unverified", {
          note: "Public catalog of known breaches, maintained by HIBP.",
        })
      );
      ctx.emit(
        note("VEYLSINT", "breach", "Automated breach enumeration requires a HIBP API key (paid). The key would live on a self-hosted backend, never in this static site.", "https://haveibeenpwned.com/API/Key")
      );
    },
  },
  {
    key: "ipwhois",
    name: "IP geolocation",
    description: "Country, region, city, coordinates, timezone, ASN, ISP and hosting/proxy flags for an IP address.",
    category: "Network",
    provider: "ipwho.is",
    homepage: "https://ipwho.is/",
    types: ["ip"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      const ip = ctx.query;
      const url = `https://ipwho.is/${encodeURIComponent(ip)}`;
      const data = await fetchJSON<Record<string, unknown>>(url, { signal: ctx.signal, timeout: 10000 });
      if (data.success === false) {
        ctx.emit(note("ipwho.is", "geolocation", String(data.message || "No data for this IP."), url));
        return;
      }
      const push = (label: string, value: unknown, category = "geo") => {
        if (value === undefined || value === null || value === "") return;
        ctx.emit(mk("ipwho.is", category, label, String(value), url, "unverified"));
      };
      push("continent", data.continent);
      push("country", data.country);
      push("country code", data.country_code);
      push("region", data.region);
      push("city", data.city);
      push("postal", data.postal);
      push("timezone", (data.timezone as Record<string, unknown> | undefined)?.id);
      push("UTC offset", (data.timezone as Record<string, unknown> | undefined)?.utc);
      const connection = (data.connection || {}) as Record<string, unknown>;
      push("ASN", connection.asn, "asn");
      push("ISP", connection.isp, "asn");
      push("organization", connection.org, "asn");
      push("connection domain", connection.domain, "asn");
      const latitude = Number(data.latitude);
      const longitude = Number(data.longitude);
      if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
        ctx.emit(
          mk("ipwho.is", "geo", "coordinates", `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`, `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=8/${latitude}/${longitude}`, "unverified", {
            note: "Approximate geolocation. Never treat as a person's location.",
          })
        );
      }
      const security = (data.security || {}) as Record<string, unknown>;
      for (const [key, value] of Object.entries(security)) {
        if (value === true) push(`security: ${key}`, "true", "security");
      }
    },
  },
  {
    key: "internetdb",
    name: "Shodan InternetDB",
    description: "Public, keyless banner summary: open ports, hostnames, CPEs, tags and CVE identifiers observed for an IP.",
    category: "Network",
    provider: "Shodan InternetDB",
    homepage: "https://internetdb.shodan.io/",
    types: ["ip"],
    keyless: true,
    browser: true,
    backend: true,
    notes: "Banner observations do not imply a vulnerability is exploitable.",
    async run(ctx) {
      const ip = ctx.query;
      const url = `https://internetdb.shodan.io/${encodeURIComponent(ip)}`;
      let data: Record<string, unknown>;
      try {
        data = await fetchJSON<Record<string, unknown>>(url, { signal: ctx.signal, timeout: 10000 });
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) {
          ctx.emit(note("Shodan InternetDB", "port", "No public InternetDB observations for this IP.", url));
          return;
        }
        throw error;
      }
      const shodan = `https://www.shodan.io/host/${encodeURIComponent(ip)}`;
      const ports = Array.isArray(data.ports) ? (data.ports as number[]) : [];
      if (ports.length) {
        ctx.emit(mk("Shodan InternetDB", "port", "observed open ports", ports.join(", "), shodan, "unverified", { note: "Observed by Shodan; verify independently." }));
      }
      for (const host of (Array.isArray(data.hostnames) ? (data.hostnames as string[]) : []).slice(0, 25)) {
        ctx.emit(mk("Shodan InternetDB", "dns", "observed hostname", host, shodan, "unverified"));
      }
      for (const cpe of (Array.isArray(data.cpes) ? (data.cpes as string[]) : []).slice(0, 25)) {
        ctx.emit(mk("Shodan InternetDB", "tech", "CPE", cpe, shodan, "unverified"));
      }
      for (const vuln of (Array.isArray(data.vulns) ? (data.vulns as string[]) : []).slice(0, 50)) {
        ctx.emit(mk("Shodan InternetDB", "vuln", "CVE observation", vuln, shodan, "unverified", { note: "A banner observation is not proof of exploitability." }));
      }
      if (Array.isArray(data.tags) && data.tags.length) {
        ctx.emit(mk("Shodan InternetDB", "tech", "tags", (data.tags as string[]).join(", "), shodan, "unverified"));
      }
      if (!ports.length && !data.tags) {
        ctx.emit(note("Shodan InternetDB", "port", "No ports or banners were returned for this IP.", url));
      }
    },
  },
  {
    key: "ptr",
    name: "Reverse DNS",
    description: "PTR hostname for an IP address via public DNS-over-HTTPS.",
    category: "DNS",
    provider: "Cloudflare DNS-over-HTTPS",
    homepage: "https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/",
    types: ["ip"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const arpa = reverseArpa(ctx.query);
      const response = await doh(arpa, "PTR", ctx.signal);
      const answers = response.Answer || [];
      if (!answers.length) {
        ctx.emit(note("Cloudflare DoH", "DNS", "No PTR record was returned for this IP.", `https://dns.google/resolve?name=${encodeURIComponent(arpa)}&type=PTR`));
        return;
      }
      for (const answer of answers) {
        ctx.emit(mk("Cloudflare DoH", "DNS", "PTR hostname", answer.data, `https://dns.google/resolve?name=${encodeURIComponent(arpa)}&type=PTR`, "verified"));
      }
    },
  },
  {
    key: "phone",
    name: "Phone parsing",
    description: "Offline E.164 validation and formatting using libphonenumber metadata. No HLR lookup is performed.",
    category: "Communications",
    provider: "libphonenumber (offline)",
    homepage: "https://github.com/catamphetamine/libphonenumber-js",
    types: ["phone"],
    keyless: true,
    browser: true,
    backend: true,
    async run(ctx) {
      const locale = typeof navigator !== "undefined" ? navigator.language.split("-")[1] || "US" : "US";
      let parsed = parsePhoneNumberFromString(ctx.query, locale as never);
      if (!parsed) parsed = parsePhoneNumberFromString(ctx.query, "US");
      if (!parsed) {
        ctx.emit(note("VEYLSINT phone parser", "phone", "Could not parse this number. Use international format, e.g. +14155550123.", null));
        return;
      }
      ctx.emit(mk("VEYLSINT phone parser", "phone", "valid number", parsed.isValid() ? "yes" : "no", null, "verified"));
      if (parsed.isValid()) {
        ctx.emit(mk("VEYLSINT phone parser", "phone", "E.164", parsed.number, null, "verified"));
        ctx.emit(mk("VEYLSINT phone parser", "phone", "international", parsed.formatInternational(), null, "verified"));
        ctx.emit(mk("VEYLSINT phone parser", "phone", "national", parsed.formatNational(), null, "verified"));
        if (parsed.country) {
          let countryName: string = parsed.country;
          try {
            countryName = new Intl.DisplayNames(["en"], { type: "region" }).of(parsed.country) || parsed.country;
          } catch {
            /* ignore */
          }
          ctx.emit(mk("VEYLSINT phone parser", "phone", "country", `${countryName} (${parsed.country})`, null, "verified"));
        }
        ctx.emit(mk("VEYLSINT phone parser", "phone", "line type", parsed.getType() || "unknown", null, "unverified", { note: "Type is inferred from number ranges, not a live carrier lookup." }));
        const national = parsed.nationalNumber;
        const country = (parsed.country || "").toLowerCase();
        ctx.emit(mk("VEYLSINT", "manual-profile", "WhatsApp check", `https://wa.me/${parsed.number.replace("+", "")}`, `https://wa.me/${parsed.number.replace("+", "")}`, "unverified", { note: "Manual link. Presence on WhatsApp is not asserted." }));
        if (country) {
          ctx.emit(mk("VEYLSINT", "manual-profile", "Truecaller check", `https://www.truecaller.com/search/${country}/${national}`, `https://www.truecaller.com/search/${country}/${national}`, "unverified", { note: "Manual third-party lookup." }));
        }
      } else {
        ctx.emit(note("VEYLSINT phone parser", "phone", "The number is not valid for its country code. No carrier or ownership claim is made.", null));
      }
    },
  },
  {
    key: "wikipedia",
    name: "Wikipedia search",
    description: "Public encyclopedic search results with direct article links.",
    category: "Public data",
    provider: "Wikimedia Foundation",
    homepage: "https://www.wikipedia.org/",
    types: ["name", "query"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(ctx.query)}&srlimit=8&format=json&origin=*`;
      const data = await fetchJSON<{ query?: { search?: Array<Record<string, unknown>> } }>(url, { signal: ctx.signal, timeout: 10000 });
      const results = data.query?.search || [];
      ctx.emit(mk("Wikipedia", "public-data", "search results", String(results.length), `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(ctx.query)}`, "verified"));
      for (const result of results) {
        const title = String(result.title || "");
        const snippet = String(result.snippet || "").replace(/<[^>]+>/g, "");
        if (!title) continue;
        ctx.emit(mk("Wikipedia", "public-data", title, snippet || "article", `https://en.wikipedia.org/?curid=${result.pageid}`, "verified", { note: "Encyclopedic reference, not an identity confirmation." }));
      }
    },
  },
  {
    key: "hn",
    name: "Hacker News",
    description: "Public Hacker News stories and discussions via the Algolia API.",
    category: "Public data",
    provider: "Algolia / Hacker News",
    homepage: "https://hn.algolia.com/api",
    types: ["name", "query", "username"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(ctx.query)}&tags=story&hitsPerPage=8`;
      const data = await fetchJSON<{ hits?: Array<Record<string, unknown>>; nbHits?: number }>(url, { signal: ctx.signal, timeout: 10000 });
      const hits = data.hits || [];
      ctx.emit(mk("Hacker News", "public-data", "stories", String(data.nbHits ?? hits.length), `https://hn.algolia.com/?q=${encodeURIComponent(ctx.query)}`, "verified"));
      for (const hit of hits) {
        const title = String(hit.title || hit.story_title || "untitled");
        const target = String(hit.url || hit.story_url || `https://news.ycombinator.com/item?id=${hit.objectID}`);
        const author = String(hit.author || "");
        const points = Number(hit.points || 0);
        ctx.emit(mk("Hacker News", "public-data", title, target, target, "unverified", { note: `${points} points${author ? ` · by ${author}` : ""}` }));
      }
    },
  },
  {
    key: "openalex",
    name: "OpenAlex",
    description: "Open scholarly index: authors, works, institutions and citation counts.",
    category: "Public data",
    provider: "OpenAlex",
    homepage: "https://openalex.org/",
    types: ["name", "query"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      if (ctx.type === "name") {
        const url = `https://api.openalex.org/authors?search=${encodeURIComponent(ctx.query)}&per-page=6`;
        const data = await fetchJSON<{ results?: Array<Record<string, unknown>> }>(url, { signal: ctx.signal, timeout: 12000 });
        for (const author of data.results || []) {
          const name = String(author.display_name || "");
          if (!name) continue;
          const institutions = Array.isArray(author.last_known_institutions)
            ? (author.last_known_institutions as Array<Record<string, unknown>>).map((i) => String(i.display_name || "")).filter(Boolean).slice(0, 3).join(", ")
            : "";
          ctx.emit(mk("OpenAlex", "public-data", `author: ${name}`, institutions || "independent researcher", String(author.id || "https://openalex.org/"), "unverified", {
            note: `${author.works_count ?? 0} works · ${author.cited_by_count ?? 0} citations${author.orcid ? ` · ORCID ${author.orcid}` : ""}`,
          }));
        }
        return;
      }
      const url = `https://api.openalex.org/works?search=${encodeURIComponent(ctx.query)}&per-page=6`;
      const data = await fetchJSON<{ results?: Array<Record<string, unknown>> }>(url, { signal: ctx.signal, timeout: 12000 });
      for (const work of data.results || []) {
        const title = String(work.display_name || work.title || "");
        if (!title) continue;
        const authors = Array.isArray(work.authorships)
          ? (work.authorships as Array<Record<string, unknown>>)
              .map((a) => String((a.author as Record<string, unknown> | undefined)?.display_name || ""))
              .filter(Boolean)
              .slice(0, 4)
              .join(", ")
          : "";
        const link = work.doi ? String(work.doi) : String(work.id || "https://openalex.org/");
        ctx.emit(mk("OpenAlex", "public-data", title, authors || "scholarly work", link, "unverified", {
          note: `${work.publication_year ?? "year?"} · ${work.cited_by_count ?? 0} citations`,
        }));
      }
    },
  },
  {
    key: "archive",
    name: "Internet Archive search",
    description: "Public archive items: documents, media, collections and historical records.",
    category: "Archives",
    provider: "Internet Archive",
    homepage: "https://archive.org/",
    types: ["name", "query"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      const url =
        "https://archive.org/advancedsearch.php?q=" +
        encodeURIComponent(ctx.query) +
        "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=year&fl%5B%5D=mediatype&rows=8&output=json";
      const data = await fetchJSON<{ response?: { docs?: Array<Record<string, unknown>>; numFound?: number } }>(url, { signal: ctx.signal, timeout: 12000 });
      const docs = data.response?.docs || [];
      ctx.emit(mk("Internet Archive", "archive", "items", String(data.response?.numFound ?? docs.length), `https://archive.org/search?query=${encodeURIComponent(ctx.query)}`, "verified"));
      for (const doc of docs) {
        const id = String(doc.identifier || "");
        if (!id) continue;
        const title = String(doc.title || id);
        ctx.emit(mk("Internet Archive", "archive", title, `${doc.mediatype || "item"}${doc.year ? ` · ${doc.year}` : ""}`, `https://archive.org/details/${encodeURIComponent(id)}`, "verified"));
      }
    },
  },
  {
    key: "github-repos",
    name: "GitHub repository search",
    description: "Public repositories matching a query, sorted by stars.",
    category: "Public data",
    provider: "GitHub REST API",
    homepage: "https://docs.github.com/rest/search",
    types: ["query", "name"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(ctx.query)}&sort=stars&order=desc&per_page=8`;
      let data: { items?: Array<Record<string, unknown>>; total_count?: number };
      try {
        data = await fetchJSON<{ items?: Array<Record<string, unknown>>; total_count?: number }>(url, { signal: ctx.signal, timeout: 10000 });
      } catch (error) {
        if (error instanceof HttpError && error.status === 403) {
          ctx.emit(note("GitHub search", "rate limit", "GitHub's unauthenticated rate limit was reached. Try again later.", "https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting"));
          return;
        }
        throw error;
      }
      const items = data.items || [];
      ctx.emit(mk("GitHub", "repository", "repositories", String(data.total_count ?? items.length), `https://github.com/search?q=${encodeURIComponent(ctx.query)}&type=repositories`, "verified"));
      for (const repo of items) {
        ctx.emit(mk("GitHub", "repository", String(repo.full_name || ""), String(repo.description || repo.language || "public repository"), String(repo.html_url || "https://github.com"), "unverified", {
          note: `★ ${repo.stargazers_count ?? 0} · forks ${repo.forks_count ?? 0} · ${repo.language || "unknown language"}`,
        }));
      }
    },
  },
  {
    key: "url-intel",
    name: "URL analysis",
    description: "Parse a URL, show its components and open authoritative reputation checks. No page content is fetched by VEYLSINT.",
    category: "Web",
    provider: "Local parsing + reputation links",
    homepage: "https://urlscan.io/",
    types: ["url"],
    keyless: true,
    browser: true,
    backend: false,
    async run(ctx) {
      let url: URL;
      try {
        url = new URL(normalizeQuery(ctx.raw, "url"));
      } catch {
        ctx.emit(note("VEYLSINT URL parser", "url", "This is not a valid absolute URL.", null));
        return;
      }
      const push = (label: string, value: string) => ctx.emit(mk("VEYLSINT URL parser", "url", label, value, url.toString(), "verified"));
      push("scheme", url.protocol.replace(":", ""));
      push("hostname", url.hostname);
      if (url.port) push("port", url.port);
      push("path", url.pathname || "/");
      push("query parameters", String([...url.searchParams.keys()].length));
      if (url.username || url.password) {
        ctx.emit(mk("VEYLSINT URL parser", "url", "embedded credentials", "present", null, "verified", { note: "Do not share URLs containing credentials." }));
      }
      const encoded = encodeURIComponent(url.toString());
      const links: Array<[string, string]> = [
        ["urlscan.io", `https://urlscan.io/search/#${encoded}`],
        ["VirusTotal", `https://www.virustotal.com/gui/url/${encoded}`],
        ["Google Safe Browsing", `https://transparencyreport.google.com/safe-browsing/search?url=${encoded}`],
        ["Wayback Machine", `https://web.archive.org/web/*/${url.toString()}`],
      ];
      for (const [name, link] of links) {
        ctx.emit(mk("VEYLSINT reputation links", "reputation", `${name} (manual)`, link, link, "unverified", { note: "Manual third-party check. VEYLSINT does not assert a verdict." }));
      }
    },
  },
];

export const SOURCE_INFO: SourceInfo[] = SOURCES.map((source) => {
  const copy: Record<string, unknown> = { ...source };
  delete copy.run;
  return copy as unknown as SourceInfo;
});
export const SOURCE_BY_KEY = new Map(SOURCES.map((source) => [source.key, source]));

export function sourcesForType(type: SelectorType): SourceInfo[] {
  return SOURCE_INFO.filter((source) => source.types.includes(type));
}

export function defaultSourceKeys(type: SelectorType): string[] {
  return sourcesForType(type).map((source) => source.key);
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export interface RunHandlers {
  signal?: AbortSignal;
  onFinding?: (finding: Finding) => void;
  onSource?: (state: SourceState) => void;
  onProgress?: (findingCount: number) => void;
}

export async function runInvestigation(
  rawQuery: string,
  type: SelectorType,
  sourceKeys: string[],
  handlers: RunHandlers = {}
): Promise<Investigation> {
  const query = normalizeQuery(rawQuery, type);
  const startedAt = Date.now();
  const applicable = SOURCES.filter((source) => source.types.includes(type) && sourceKeys.includes(source.key));
  const selected = applicable.length ? applicable : SOURCES.filter((source) => source.types.includes(type));
  const findings: Finding[] = [];
  const sourceRuns: SourceState[] = selected.map((source) => ({
    key: source.key,
    name: source.name,
    status: "idle" as SourceStatus,
    count: 0,
  }));

  const identity = mk("VEYLSINT", "identity", `${type} selector`, query, null, "verified", {
    note: "Normalized selector used for this investigation.",
  });
  findings.push(identity);
  handlers.onFinding?.(identity);

  const publish = (state: SourceState) => {
    const index = sourceRuns.findIndex((s) => s.key === state.key);
    if (index >= 0) sourceRuns[index] = { ...state };
    handlers.onSource?.({ ...state });
  };

  const emitFor = (key: string) => (finding: Finding) => {
    findings.push(finding);
    const state = sourceRuns.find((s) => s.key === key);
    if (state) {
      state.count += 1;
      handlers.onSource?.({ ...state });
    }
    handlers.onFinding?.(finding);
    handlers.onProgress?.(findings.length);
  };

  await Promise.all(
    selected.map(async (source) => {
      if (handlers.signal?.aborted) {
        publish({ ...sourceRuns.find((s) => s.key === source.key)!, status: "stopped" });
        return;
      }
      const started = Date.now();
      const startIso = new Date(started).toISOString();
      publish({
        key: source.key,
        name: source.name,
        status: "running",
        count: 0,
        startedAt: startIso,
      });
      try {
        await source.run({
          raw: rawQuery,
          query,
          type,
          signal: handlers.signal,
          emit: emitFor(source.key),
        });
        const finished = Date.now();
        const existing = sourceRuns.find((s) => s.key === source.key);
        publish({
          key: source.key,
          name: source.name,
          status: "ok",
          count: existing?.count ?? 0,
          startedAt: startIso,
          finishedAt: new Date(finished).toISOString(),
          durationMs: finished - started,
        });
      } catch (error) {
        if (handlers.signal?.aborted) {
          publish({
            key: source.key,
            name: source.name,
            status: "stopped",
            count: sourceRuns.find((s) => s.key === source.key)?.count ?? 0,
            startedAt: startIso,
            finishedAt: new Date().toISOString(),
            durationMs: Date.now() - started,
          });
          return;
        }
        const message = error instanceof Error ? error.message : "source unavailable";
        const state = sourceRuns.find((s) => s.key === source.key);
        publish({
          key: source.key,
          name: source.name,
          status: "error",
          count: state?.count ?? 0,
          error: message,
          startedAt: startIso,
          finishedAt: new Date().toISOString(),
          durationMs: Date.now() - started,
        });
        const failure = mk(source.name, "system", "source unavailable", message, source.homepage, "unverified", {
          note: "The source did not return usable data. Nothing was fabricated.",
        });
        findings.push(failure);
        handlers.onFinding?.(failure);
      }
    })
  );

  const finishedAt = Date.now();
  const aborted = Boolean(handlers.signal?.aborted);
  const hadError = sourceRuns.some((s) => s.status === "error");
  const investigation: Investigation = {
    id: `inv_${finishedAt}_${Math.random().toString(36).slice(2, 8)}`,
    query,
    type,
    createdAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    durationMs: finishedAt - startedAt,
    findings,
    sources: selected.map((source) => source.key),
    sourceRuns,
    notes: "",
    status: aborted ? "stopped" : hadError ? "error" : "complete",
    mode: "browser",
  };
  return investigation;
}

/* ------------------------------------------------------------------ */
/* Extra helpers                                                       */
/* ------------------------------------------------------------------ */

function vcardName(vcard: unknown): string | null {
  try {
    if (Array.isArray(vcard) && vcard.length >= 2 && Array.isArray(vcard[1])) {
      for (const item of vcard[1] as unknown[]) {
        if (Array.isArray(item) && item[0] === "fn") return String(item[3]);
      }
    }
  } catch {
    return null;
  }
  return null;
}

function imageExists(url: string, timeout = 6000): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(false);
      return;
    }
    const image = new Image();
    const timer = setTimeout(() => {
      image.src = "";
      resolve(false);
    }, timeout);
    image.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    image.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    image.src = url;
  });
}

/** HIBP Pwned Passwords k-anonymity check. The password never leaves the browser. */
export async function checkPassword(password: string): Promise<{ count: number; prefix: string }> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const prefix = hex.slice(0, 5);
  const suffix = hex.slice(5);
  const text = await fetchText(`https://api.pwnedpasswords.com/range/${prefix}`, { timeout: 10000 });
  for (const line of text.split(/\r?\n/)) {
    const [hashSuffix, count] = line.split(":");
    if (hashSuffix?.toUpperCase() === suffix) return { count: Number(count || 0), prefix };
  }
  return { count: 0, prefix };
}

/** SHA-256 of a file, used by image intelligence. */
export async function sha256(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
