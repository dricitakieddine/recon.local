# Sources, coverage and confidence

VEYLSINT is deliberately conservative. This page documents what is queried, what is only a link-out, and how confidence is assigned.

## Confidence model

| Marker | Meaning |
|---|---|
| **verified** (green) | The value was read directly from the named authoritative source. Examples: a DNS answer from Cloudflare DoH, a GitHub profile field from the GitHub API, an RDAP event from RDAP.net. |
| **unverified** (grey) | Third-party enrichment, a search match, an inference, a passive observation or a manual verification link. Examples: OTX passive DNS, Shodan banner observations, search candidates, a profile URL that may or may not exist. |

There are no invented percentages or “risk scores”. The UI never upgrades an unverified value to verified for visual effect.

## Browser sources

| Key | Provider | Types | Notes |
|---|---|---|---|
| `dns` | Cloudflare DNS-over-HTTPS | domain, email, url | A, AAAA, MX, TXT, NS, CNAME, CAA, SOA, SPF, DMARC |
| `rdap` | RDAP.net | domain, ip, url | Registration events, status, nameservers, entities, IP networks |
| `wayback` | Internet Archive | domain, url | Availability API + CDX first/last capture |
| `otx` | AlienVault OTX | domain, ip, url | Public pulses, reputation, passive DNS |
| `github` | GitHub REST API | username | Profile and recent public repositories |
| `github-search` | GitHub REST API | username, name | Public user search |
| `profiles` | Curated profile URLs | username | Manual verification links only; no existence claim |
| `email` | Gravatar + local parsing | email | MD5 computed locally; no email sent to Gravatar |
| `breach` | Have I Been Pwned | email | Manual account links; automated API needs a paid key |
| `ipwhois` | ipwho.is | ip | Geolocation, ASN, ISP, security flags |
| `internetdb` | Shodan InternetDB | ip | Ports, hostnames, CPEs, CVEs, tags |
| `ptr` | Cloudflare DoH | ip | Reverse DNS |
| `phone` | libphonenumber | phone | Offline validation and formatting |
| `wikipedia` | Wikimedia API | name, query | Encyclopedic search |
| `hn` | Algolia / Hacker News | name, query, username | Public stories and discussion |
| `openalex` | OpenAlex | name, query | Authors, works, citations |
| `archive` | Internet Archive | name, query | Archive item search |
| `github-repos` | GitHub REST API | query, name | Public repository search |
| `url-intel` | Local URL parser + links | url | Components + reputation link-outs |

## Manual link-outs (not automated)

These are shown as links because a browser request is unreliable or blocked. VEYLSINT does not claim an automated result from them.

- **Have I Been Pwned account check** — authoritative breach lookup; API requires a paid key.
- **Profile matrix** — X, Instagram, Reddit, TikTok, YouTube, Twitch, Medium, Dev.to, GitLab, Bitbucket, Codeberg, Keybase, Hacker News, Mastodon, Telegram, Pinterest, Steam, Behance, Dribbble, Kaggle, Docker Hub, npm.
- **URL reputation** — urlscan.io, VirusTotal, Google Safe Browsing.
- **Reverse image** — Google Lens, Yandex Images, Bing Visual Search, TinEye.
- **File reputation** — VirusTotal and MalwareBazaar by SHA-256.

## Tested and excluded

| Source | Reason |
|---|---|
| `crt.sh` | Browser fetch timed out consistently |
| `rdap.org` | No usable CORS for a static page; `rdap.net` used instead |
| Reddit public API | CORS/403 for browser use |
| urlscan.io API | No usable CORS; manual link only |
| Dark web / paste monitoring | No coverage claimed |
| People-search data brokers | Not included; privacy and legal risk |

## Failure handling

- Each source has an independent timeout.
- A failed source produces a `system` finding naming the error. It never produces fabricated rows.
- Partial results are kept when one source fails.
- GitHub unauthenticated rate limits (60/hour per IP) are reported explicitly.
- IPv4 and IPv6 are handled where the source supports them.

## Selector detection

| Input | Detected type |
|---|---|
| `analyst@example.com` | email |
| `8.8.8.8`, `2606:4700::1111` | IP |
| `https://example.com/path` | URL |
| `+14155550123` | phone |
| `example.com` | domain |
| `torvalds`, `@torvalds` | username |
| multi-word text | name |

You can always override the detected type.
