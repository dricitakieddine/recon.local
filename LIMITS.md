# LIMITS.md — what breaks, what needs keys later, legal notes

recon.local v1 uses **only free, keyless public sources**. This document is honest about what works, what doesn't, what's flaky, and what would need a paid/keyed API later.

---

## Honesty model (read first)

- **confidence = verified** only when a fact is read directly from an authoritative source (a DNS record, an RDAP field, a TLS cert field, an HTTP header, an EXIF field, a libphonenumber lookup, …). **confidence = unverified** for anything inferred, heuristic, single-source, or not corroborated. **No inference is presented as fact.**
- **Absence of a finding ≠ absence of a fact.** Empty results, timeouts, 429s, captchas, blocks, and malformed responses are shown, not hidden.
- A **username finding means "a profile page is reachable", NOT "this human owns the account".** A **phone carrier means "prefix-based inference", NOT a live HLR check.** **GPS/EXIF can be spoofed.** **A reverse-image link is a starting point, not a match.** These are labelled `unverified`.
- Results can be **incomplete, stale, rate-limited, or wrong.** Verify independently before acting.

---

## Per-module limits

### username
- **JSON site list (123 entries)** is best-effort; sites change URL shapes, add auth, or block bots. A 200 + no negative markers → `unverified`, never "owned". Redirect-to-home/login, "no such user", captcha/soft-block, and per-site absence/presence markers are filtered (false-positive heuristics), but **false positives and false negatives both occur**.
- **Bot protection / Cloudflare / rate limiting** on individual sites → skipped or `unverified`; never crashes.
- **No keyless "is this account really theirs" verification.** Ownership is out of scope.
- `no_url_check` sites are less reliable.

### email
- **DNS MX/SPF/DMARC** are authoritative reads, but absence of a record is itself a fact; a domain can still accept mail via fallback. **SPF/DMARC semantics aren't fully evaluated** (no `spf`/`dmarc` alignment engine).
- **Gravatar** probe verifies a Gravatar exists for the MD5; it does **not** verify the email owner. 
- **Breach checks: hints only.** There is **no keyless full-corpus breach API**. We emit `unverified` hints + links (Have I Been Pwned, BreachDirectory, Firefox Monitor). HIBP's API needs a key; breach dumps are not re-fetched; **we do not echo leaked passwords**. (Some third-party keyless COMB endpoints exist but are unreliable and privacy-hazardous; intentionally not used.)
- We do **not** verify deliverability, run SMTP `RCPT TO`, or check mailbox existence.

### domain
- **RDAP** via `rdap.org`; some TLDs have spotty RDAP; **WHOIS fallback is not fully implemented** (RDAP primary; `port43` surfaced). Registrant fields are often **redacted** (GDPR) → `unverified`/absent.
- **DNS** results depend on the resolver; **DNSSEC not validated**; we read current records only.
- **crt.sh** Certificate Transparency can be **slow / flaky / 429**; subdomain extraction is best-effort; `*.` wildcards stripped; presence in CT ≠ live host. Capped by the 15s module timeout → partial.
- **Wayback CDX** (`web.archive.org`) can be **slow / 429**; first/last snapshot timestamps for `statuscode:200` only; snapshot links constructed; **no guarantee the snapshot still loads**; "no snapshots" ≠ "site never existed".
- **Passive only** — no active subdomain brute-forcing, no zone transfer.

### ip
- **RDAP** via `rdap.org`; ASN/org best-effort from RDAP `entities`/`autnums`; **no dedicated ASN route** (BGPView etc. not wired); accuracy varies. **Private/reserved/loopback** addresses skip external sources. Reverse DNS depends on PTR records. 
- **Port hints via Shodan InternetDB** (keyless): **InternetDB is a snapshot, not a live scan**; ports may be stale; **not a vulnerability assessment**; CPE/CVE entries are sourced, `unverified`, and **not exploitability proof**. **No active port scanning** (and you shouldn't scan targets you don't own). IPv6 reverse DNS supported; InternetDB port hints are IPv4-only here.
- **ASN/org is not geolocation.** Country from RDAP is registry country, not physical location.

### phone
- **Fully offline (libphonenumber bundled metadata).** E.164 + validity + number type are syntactic; **carrier is prefix-based inference, NOT a live carrier/HLR/roaming check**; region from country code; timezone from number; **ownership, current carrier, and reachability are unverified.** Numbers without `+` are parsed with a `US`/`GB` fallback and may mis-detect region. No keyless live-lookup source is used.

### image
- EXIF can be **absent, stripped, or spoofed**; GPS, timestamps, device fields are `unverified`. Some formats (JPEG/PNG/…) supported via Pillow. **Perceptual hashes (aHash/dHash)** are near-duplicate aids, not exact identity. MD5/SHA-256 exact. 
- **Reverse-image = deep links only** (Google Lens, TinEye, Yandex, Bing, Baidu). **No keyless reverse-image API**; and **the image must be publicly reachable** for those services. Local uploads are analyzed locally but can't be reverse-searched without a public URL.
- Local uploads are processed in memory; raw bytes stored truncated to 64 KB; **not a forensic image tool.**

### metadata
- HTTP headers depend on what the server sends; **tech fingerprinting is heuristic** (`unverified`); **no Wappalyzer-grade coverage.** TLS reads the presented cert (doesn't validate chain against a custom trust store beyond default context; `notBefore/notAfter`, issuer, SAN, serial shown); **TLS interception/proxies can alter results.** Sites behind bot walls may return blocks. 

---

## Cross-cutting limits

- **Rate limiting** protects us and the targets; aggressive settings can cause more 429s. Per-host + global token bucket; honor `Retry-After` on 429 (surfaced, not auto-retried into a hit). **We don't bypass captchas or auth.**
- **Hard timeout** default 15s/module → **partial results + marker** on expiry; a slow source won't hang a search.
- **Cache** TTL per module; stale data possible within TTL; clear in `/settings`. Cached findings keep original `fetched_at`.
- **Proxy** string supported; proxies can alter results/see your queries.
- **Kill switch** aborts in-flight; partial results kept; reset to re-arm.
- **Stub mode** returns shipped fixtures; **not real data**; clearly for offline UI testing.
- **No auth, local-only.** Anyone with local shell/disk access can read the DB + stored raw. Don't expose on a network.
- **Stored raw truncated to 64 KB/fetch**; **not a full archive.** Some raw responses may contain personal data; clean up cases + cache when done.
- **No dark-web, no paid APIs, no ML scoring.**

---

## Which sources break (known)

| source | typical failure | handling |
|---|---|---|
| individual username sites | 404/410, redirect-to-home/login, captcha, 429, bot wall, JSON shape changes | skipped / `unverified`; never crashes |
| `rdap.org` | slow, 429, sparse TLD RDAP, redacted fields | `unverified`; partial; timeout |
| `crt.sh` | slow, 429, huge JSON, truncated | timeout → partial; raw truncated 64KB |
| `web.archive.org` CDX | slow, 429, no snapshots | `unverified`; no-crash |
| Gravatar | 404 no avatar, 429 | no finding; no-crash |
| HIBP / breach sites | **needs key**; no keyless API | `unverified` hint + link only |
| Shodan InternetDB | 404 no data, stale snapshot | `unverified`; no-crash |
| system DNS resolver | NXDOMAIN, timeout, no dnspython | empty; stdlib fallback for A/AAAA |
| TLS handshake | cert error, TLS interception, non-443 | `unverified`; no-crash |
| reverse-image services | need public URL; no keyless API | deep link only |
| general targets | **network killed mid-search** | **graceful degradation; no unhandled errors; partial kept; kill switch** |

---

## Which need keys later (v2+, NOT required for v1)

- **Have I Been Pwned** API (breach checks; currently hints/links only).
- **Shodan** full API (InternetDB keyless snapshot is used now).
- **Censys**, **SecurityTrails**, **VirusTotal**, **AlienVault OTX**, **urlscan.io** (richer CT/DNS/reputation; keyless tiers exist but not wired).
- **Hunter.io / Clearbit** (email verification/enrichment).
- **Numverify / Twilio Lookup** (live phone HLR/carrier; currently offline prefix inference).
- **SerpAPI / Google CSE / Bing Search API** (real reverse-image; currently deep links).
- **OpenCorporates / paid WHOIS** (registrant data often redacted in keyless RDAP).
- **A proper ASN service** (BGPView-style; currently RDAP-best-effort).

None of these are needed to run v1.

---

## Legal notes (not legal advice)

- **Authorized use only.** Only investigate targets you have explicit permission to investigate. Public availability of data does not equal permission to process it.
- **Privacy / data protection.** OSINT on identifiable people can trigger privacy law (e.g. GDPR/CCPA), data-protection duties, and ethical obligations. Minimize collection; don't store more than needed; don't re-identify private individuals; respect rights; consider impact. Breach hints do not authorize using leaked credentials.
- **Terms of service.** Querying a site's public pages is generally fine, but **don't bypass auth/captchas/rate limits**, don't scrape behind logins, and respect `robots.txt`/ToS where applicable. recon.local does not circumvent protections; it respects rate limits and reports blocks. **No active scanning** of systems you don't own.
- **Computer misuse.** No unauthorized access. Port hints from a public snapshot ≠ permission to connect. Reverse-image/CT/Wayback are passive.
- **No paid keys needed; no data sent to us.** All outbound goes to keyless public sources you're querying; recon.local itself phones home nowhere. **Those sources may log your queries** outside your control; use a proxy/VPN for OPSEC if required, and consider legal requirements on retaining logs.
- **Local-only, no auth.** Run on a trusted machine bound to 127.0.0.1. Secure or delete the local database + raw store. Don't expose on a network.
- **Not a forensic/legal tool.** Verify independently; preserve evidence per your own procedures if results matter. **This is not legal advice.**
