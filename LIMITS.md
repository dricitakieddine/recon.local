# Limits and honest caveats

VEYLSINT is a research aid. It deliberately does not guess, and it does not hide failures. This document lists what the current build can and cannot do.

## Honesty model (read first)

- **verified** means the value was read directly from the named authoritative source: a DNS answer, an RDAP field, a GitHub API field, an HTTPS certificate, an EXIF tag, an offline libphonenumber parse.
- **unverified** means third-party enrichment, a search match, a passive observation, an inference or a manual link-out.
- **Absence of a finding is not proof of absence.** Empty results, timeouts, 403/429 responses, CORS blocks and malformed responses are surfaced, not hidden.
- A username match means a public profile URL exists or was returned by a search. It does **not** prove that a person owns the account.
- An IP location is approximate and often registry-level. It is not a physical address.
- EXIF and GPS can be stripped or forged. A reverse-image link is a lead, not a match.
- Public sources can be stale, incomplete, rate-limited or wrong. Verify independently.

## Public GitHub Pages build

The public site is a static Next.js export. It has no server and no secrets.

| Capability | Status |
|---|---|
| Direct browser calls to CORS-enabled public APIs | ✅ |
| DNS-over-HTTPS, RDAP, Wayback, OTX, GitHub, ipwho.is, Shodan InternetDB, Wikipedia, HN, OpenAlex | ✅ |
| Offline phone validation and formatting | ✅ |
| Local image hash, EXIF/GPS and reverse-image links | ✅ |
| HIBP Pwned Passwords k-anonymity check | ✅ |
| Account-level HIBP breach lookup | ⚠️ Manual link-out; HIBP's account API requires a paid key |
| Cases, notes, tags, stars, history | ✅ `localStorage` (one browser profile) |
| JSON / CSV / printable HTML export | ✅ generated locally |
| Server-side rate limiting, cache, shared-secret gate | ❌ requires self-hosted backend |
| Cross-device sync or multi-user access | ❌ not implemented |

### Browser constraints

- A source is only usable if it sends permissive CORS headers. Some public APIs do not, and no amount of client code can change that.
- Requests leave the browser directly for each provider. VEYLSINT itself receives nothing.
- Providers may log the selector, apply per-IP rate limits, or change their API without notice.
- GitHub's unauthenticated API allows 60 requests per hour per IP; VEYLSINT reports a rate-limit error rather than inventing data.
- Large exports and long histories are limited by browser `localStorage` quota.
- Clearing site data permanently deletes the local workspace.

## Self-hosted FastAPI build

The backend adds server-side execution:

| Capability | Status |
|---|---|
| Async module runner with hard per-module timeout | ✅ |
| Per-host and global token-bucket rate limiting | ✅ |
| SQLite response cache with TTL | ✅ |
| SQLite cases and findings | ✅ |
| Truncated raw-response store (64 KB/fetch) | ✅ |
| Optional `APP_TOKEN` shared-secret gate | ✅ |
| Network-level proxy support | ✅ |
| Multi-user accounts and permissions | ❌ single operator, no auth model |

### Backend constraints

- Binds to `127.0.0.1` by default. Do not expose it to the public internet without TLS, `APP_TOKEN` and a reverse proxy.
- The module timeout (default 15s) can return partial results.
- Cached findings keep their original fetch time. Clear the cache if you need fresh data.
- Raw responses are truncated. They are not a full archive.
- The kill switch aborts in-flight work but does not undo stored findings.

## Sources that are not automated

These are link-outs or omitted entirely because a browser request is unreliable or blocked:

| Source | Reason |
|---|---|
| `crt.sh` | Browser request timed out consistently in testing |
| `rdap.org` | No usable CORS; `rdap.net` is used instead |
| Reddit public API | CORS/403 for browser use |
| urlscan.io API | No usable CORS; manual link only |
| Account-level HIBP | Paid API key required |
| Google/Bing/Yandex/TinEye reverse image | No keyless CORS API; manual links only |
| VirusTotal / MalwareBazaar file reputation | Keys or no browser CORS; manual links only |
| Dark web and paste monitoring | No coverage claimed |
| People-search data brokers | Excluded for privacy and legal reasons |

## Known failure modes

| Source | Typical failure | Handling |
|---|---|---|
| Cloudflare DoH | NXDOMAIN, SERVFAIL, timeout | explicit error finding |
| RDAP.net | slow, 429, sparse TLD data, redacted fields | `unverified` or error; partial results kept |
| Wayback / CDX | slow, 429, no snapshots | error or empty result; never fabricated |
| AlienVault OTX | 404, 429, empty pulses | error or empty result |
| GitHub API | 403/429 rate limit | explicit rate-limit finding |
| ipwho.is | private/reserved IPs, 429 | offline note or error |
| Shodan InternetDB | 404, stale snapshot | note or empty; no invented ports |
| Wikipedia / HN / OpenAlex | no matches, 429 | empty result with source state |
| Any source | network loss or CORS block | error finding; other sources continue |

## Optional future integrations

These are not required and are not currently wired:

- Have I Been Pwned account API
- Shodan full API
- Censys, SecurityTrails, VirusTotal, urlscan.io
- Hunter.io or Clearbit enrichment
- Twilio or Numverify live phone lookup
- Paid search APIs for reverse image
- OpenCorporates or paid WHOIS

## Legal and ethical notes

This is not legal advice.

- **Authorized use only.** Only investigate targets you have a lawful basis and permission to investigate.
- **Privacy law.** OSINT on identifiable people can trigger GDPR/CCPA and similar obligations. Minimize collection, do not re-identify private individuals and delete data you no longer need.
- **Terms of service.** Respect `robots.txt`, rate limits and provider terms. Do not bypass authentication, paywalls or captchas.
- **No active scanning.** VEYLSINT reads public records and snapshots. It does not scan systems you do not own.
- **No harassment or doxxing.** Do not use VEYLSINT to stalk, intimidate, discriminate or expose private information.
- **Third parties see your queries.** Each provider may log selectors. Use appropriate operational security if that matters.
- **This is not a forensic tool.** If results matter, preserve evidence through your own procedures and verify independently.
