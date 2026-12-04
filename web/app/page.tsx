"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  AtSign,
  Database,
  FileText,
  GitBranch,
  Globe,
  History,
  KeyRound,
  Lock,
  Network,
  Phone,
  Radio,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BrandMark } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { detectSelector, SOURCE_INFO } from "@/lib/osint";
import { loadInvestigations, loadStats, type WorkspaceStats } from "@/lib/store";
import type { Investigation } from "@/lib/types";
import { cn } from "@/lib/utils";

const QUICK = [
  { href: "/domain", title: "Domain Intelligence", description: "DNS, RDAP, archives, passive DNS and threat context.", icon: Globe, example: "example.com", type: "domain" },
  { href: "/ip", title: "IP Intelligence", description: "ASN, geolocation, reverse DNS and public banner observations.", icon: Network, example: "8.8.8.8", type: "ip" },
  { href: "/email", title: "Email Intelligence", description: "MX, SPF, DMARC and a local Gravatar probe.", icon: KeyRound, example: "analyst@example.com", type: "email" },
  { href: "/username", title: "Username Intelligence", description: "GitHub profile facts plus a manual profile matrix.", icon: AtSign, example: "torvalds", type: "username" },
  { href: "/phone", title: "Phone Intelligence", description: "Offline E.164 validation, country and line type.", icon: Phone, example: "+14155550123", type: "phone" },
  { href: "/breach", title: "Breach Intelligence", description: "HIBP account links and a private password range check.", icon: ShieldCheck, example: "analyst@example.com", type: "email" },
  { href: "/people", title: "People Intelligence", description: "Public profiles, scholarly authors and archive records.", icon: Users, example: "Ada Lovelace", type: "name" },
  { href: "/public-data", title: "Public Data Search", description: "Wikipedia, Hacker News, OpenAlex and the Internet Archive.", icon: Database, example: "OSINT methodology", type: "query" },
];

function relative(iso: string): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return iso;
  const diff = Date.now() - time;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 8) return `${days}d ago`;
  return new Date(iso).toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [stats, setStats] = useState<WorkspaceStats | null>(null);
  const [recent, setRecent] = useState<Investigation[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setStats(loadStats());
    setRecent(loadInvestigations().slice(0, 6));
    setMounted(true);
  }, []);

  const browserSources = useMemo(() => SOURCE_INFO.filter((source) => source.browser), []);
  const maxActivity = Math.max(1, ...(stats?.last7Days.map((day) => day.count) || [1]));

  function openSearch(event: React.FormEvent) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    const type = detectSelector(value);
    router.push(`/search?q=${encodeURIComponent(value)}&type=${encodeURIComponent(type)}`);
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      {/* hero */}
      <section className="panel relative overflow-hidden p-5 sm:p-7 lg:p-9">
        <div className="pointer-events-none absolute -right-24 -top-32 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(74,222,128,0.13),transparent_62%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent" />
        <div className="relative grid gap-8 lg:grid-cols-[1.25fr_.75fr] lg:items-center">
          <div>
            <div className="flex items-center gap-3">
              <BrandMark size={44} />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-accent">VEYLSINT</p>
                <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-muted-foreground">the world of open intelligence</p>
              </div>
            </div>
            <h1 className="mt-6 max-w-2xl text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-foreground sm:text-4xl lg:text-[44px]">
              See the public world
              <span className="block text-accent/95 glow-text">clearly.</span>
            </h1>
            <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
              A professional intelligence workstation for domains, IPs, people, emails, usernames, phones and public records.
              Real keyless sources. Attributed evidence. No account, no API key, no upload.
            </p>

            <form onSubmit={openSearch} className="mt-6 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search a selector — example.com, 8.8.8.8, analyst@example.com, @torvalds…"
                  aria-label="Global selector search"
                  className="h-12 w-full rounded-md border border-border/90 bg-background/75 pl-10 pr-4 font-mono text-[12px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-accent/45"
                  spellCheck={false}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" size="lg" className="h-12 gap-2 bg-accent text-accent-foreground hover:bg-accent/90">
                open workspace <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                ["domain", "example.com"],
                ["ip", "8.8.8.8"],
                ["email", "analyst@example.com"],
                ["username", "torvalds"],
              ].map(([type, value]) => (
                <Link key={type} href={`/search?q=${encodeURIComponent(value)}&type=${type}`} className="chip border-dashed">
                  {type} <span className="font-mono opacity-60">{value}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <div className="rounded-lg border border-border/70 bg-background/40 p-3">
              <div className="flex items-center justify-between">
                <span className="label">engine</span>
                <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-accent">
                  <Radio className="h-3 w-3" /> live
                </span>
              </div>
              <p className="mt-2 text-sm text-foreground">Browser keyless engine</p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
                {browserSources.length} public sources queried directly from this tab, with per-source attribution and timeouts.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                <span className="flex items-center gap-1"><Lock className="h-3 w-3 text-accent" /> no key</span>
                <span className="flex items-center gap-1"><ShieldCheck className="h-3 w-3 text-accent" /> no auth</span>
                <span className="flex items-center gap-1"><Radio className="h-3 w-3 text-accent" /> no upload</span>
              </div>
            </div>
            <div className="rounded-lg border border-border/70 bg-background/40 p-3">
              <div className="flex items-center justify-between">
                <span className="label">workspace</span>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">this browser</span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <div>
                  <p className="metric text-xl">{mounted ? stats?.investigations ?? 0 : "—"}</p>
                  <p className="label mt-0.5">runs</p>
                </div>
                <div>
                  <p className="metric text-xl">{mounted ? stats?.findings ?? 0 : "—"}</p>
                  <p className="label mt-0.5">findings</p>
                </div>
                <div>
                  <p className="metric text-xl">{mounted ? stats?.cases ?? 0 : "—"}</p>
                  <p className="label mt-0.5">cases</p>
                </div>
              </div>
              <Link href="/history" className="mt-3 inline-flex items-center gap-1 text-[10px] text-accent hover:underline">
                open investigation history <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* quick investigations */}
      <section className="mt-6">
        <div className="mb-2 flex items-end justify-between">
          <div>
            <p className="eyebrow">quick investigations</p>
            <h2 className="mt-1 text-base font-semibold tracking-tight">Choose a lens</h2>
          </div>
          <Link href="/tools" className="text-[10px] text-muted-foreground hover:text-accent">
            view all sources →
          </Link>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={`${item.href}?q=${encodeURIComponent(item.example)}&type=${item.type}`} className="panel panel-hover group p-3.5">
                <div className="flex items-start justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border/80 bg-muted/40 text-accent">
                    <Icon className="h-4 w-4" />
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-colors group-hover:text-accent" />
                </div>
                <p className="mt-3 text-[13px] font-medium text-foreground">{item.title}</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{item.description}</p>
                <p className="mt-2 truncate font-mono text-[9px] text-muted-foreground/60">{item.example}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="mt-6 grid gap-3 lg:grid-cols-[1.35fr_.65fr]">
        {/* activity + recent */}
        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow">activity</p>
              <h2 className="mt-1 text-sm font-semibold">Last seven days</h2>
            </div>
            <Link href="/history" className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-accent">
              <History className="h-3 w-3" /> history
            </Link>
          </div>
          <div className="mt-4 flex h-20 items-end gap-2">
            {(stats?.last7Days || Array.from({ length: 7 }, (_, index) => ({ day: `d${index}`, count: 0 }))).map((day) => (
              <div key={day.day} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={cn("w-full rounded-sm transition-all", day.count ? "bg-accent/70" : "bg-muted")}
                    style={{ height: `${Math.max(6, (day.count / maxActivity) * 70)}px` }}
                    title={`${day.day}: ${day.count} investigations`}
                  />
                </div>
                <span className="font-mono text-[8px] text-muted-foreground/60">{day.day.slice(5)}</span>
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-border/60 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="label">recent investigations</p>
              <span className="font-mono text-[9px] text-muted-foreground">{recent.length}</span>
            </div>
            {recent.length === 0 ? (
              <div className="rounded border border-dashed border-border/70 px-3 py-6 text-center">
                <p className="text-xs text-muted-foreground">No investigations yet.</p>
                <Link href="/search" className="mt-1 inline-flex items-center gap-1 text-[11px] text-accent hover:underline">
                  run the first investigation <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {recent.map((item) => (
                  <Link key={item.id} href={`/workspace?id=${item.id}`} className="flex items-center gap-2 py-2 transition-colors hover:text-accent">
                    <span className={cn("dot", item.status === "complete" ? "dot-verified" : item.status === "error" ? "bg-destructive" : "dot-unverified")} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{item.query}</span>
                    <Badge variant="secondary" className="hidden font-mono text-[9px] sm:inline-flex">{item.type}</Badge>
                    <span className="font-mono text-[9px] text-muted-foreground">{item.findings.length} findings</span>
                    <span className="hidden w-14 text-right font-mono text-[9px] text-muted-foreground/60 sm:inline">{relative(item.createdAt)}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* source coverage */}
        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow">coverage</p>
              <h2 className="mt-1 text-sm font-semibold">Keyless sources</h2>
            </div>
            <Link href="/tools" className="text-[10px] text-muted-foreground hover:text-accent">catalog →</Link>
          </div>
          <div className="mt-3 space-y-1">
            {SOURCE_INFO.slice(0, 10).map((source) => (
              <div key={source.key} className="flex items-center gap-2 rounded border border-transparent px-1.5 py-1.5 transition-colors hover:border-border/60 hover:bg-muted/20">
                <span className="dot dot-verified" />
                <span className="min-w-0 flex-1 truncate text-[10.5px] text-foreground/85">{source.name}</span>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground/70">{source.category}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded border border-accent/20 bg-accent-soft/30 p-2.5">
            <p className="flex items-center gap-1.5 text-[10px] text-accent">
              <ShieldCheck className="h-3 w-3" /> Honest by design
            </p>
            <p className="mt-1 text-[9.5px] leading-relaxed text-muted-foreground">
              Verified means read directly from the named source. Contextual means third-party, inferred or a manual link.
              VEYLSINT never fabricates a result when a source is unavailable.
            </p>
          </div>
        </section>
      </div>

      {/* how it works */}
      <section className="mt-6 grid gap-2 md:grid-cols-3">
        {[
          { step: "01", title: "Choose a selector", detail: "VEYLSINT detects domain, IP, email, username, phone, URL or person. You can override the type and pick sources.", icon: Search },
          { step: "02", title: "Collect attributed evidence", detail: "Public keyless APIs are queried directly. Each result keeps its source URL, fetch time and confidence marker.", icon: Activity },
          { step: "03", title: "Build the case", detail: "Save to a local case, annotate findings, inspect the graph, and export JSON, CSV or a printable report.", icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.step} className="panel p-4">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-accent">{item.step}</span>
                <Icon className="h-3.5 w-3.5 text-muted-foreground" />
              </div>
              <p className="mt-2 text-[12.5px] font-medium">{item.title}</p>
              <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{item.detail}</p>
            </div>
          );
        })}
      </section>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/20 px-3 py-2 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <GitBranch className="h-3 w-3 text-accent" /> Static-first: works on GitHub Pages without a server.
        </span>
        <Link href="/about" className="hover:text-accent">architecture & legal notes →</Link>
      </div>
    </div>
  );
}
