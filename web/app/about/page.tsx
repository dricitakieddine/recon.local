import Link from "next/link";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-[820px] space-y-5 px-3 py-5 text-sm">
      <header>
        <h1 className="text-base font-semibold">recon.local</h1>
        <p className="mt-1 text-muted-foreground">
          A mini, professional, self-hosted OSINT workspace. Type a selector (username · email · domain · IP · phone · image · URL),
          get aggregated results from free, keyless public sources, and save everything into a case you can export as JSON, CSV, or a
          printable HTML report (browser print → PDF).
        </p>
      </header>

      <section>
        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What it does</h2>
        <ul className="ml-4 list-disc space-y-1 text-muted-foreground">
          <li><span className="text-foreground">Single search bar</span> with selector-type auto-detect and per-module picker chips.</li>
          <li><span className="text-foreground">Live streaming</span> results as each module returns (SSE); per-module skeleton loaders.</li>
          <li><span className="text-foreground">Normalized findings</span>: source, category, label, value, URL, confidence, fetch time, raw_ref; rendered generically.</li>
          <li><span className="text-foreground">Every finding</span> shows its source URL and fetch time; raw responses are stored truncated to 64 KB per fetch.</li>
          <li><span className="text-foreground">Cases</span>: findings grouped by category, editable notes, tag + star, timeline, “add to case” from any search; archive / delete / search.</li>
          <li><span className="text-foreground">Exports</span>: per-case JSON, CSV, printable HTML with query, timestamp, module list, methodology footer.</li>
          <li><span className="text-foreground">Reliability</span>: per-module hard timeout (partial results on expiry), per-host token-bucket rate limiting, SQLite response cache with per-module TTL, graceful handling of timeouts / 429s / captchas / empty / malformed results, global kill switch.</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Modules & data sources</h2>
        <ul className="ml-4 list-disc space-y-1 text-muted-foreground mono text-xs">
          <li><span className="text-foreground">username</span> — existence across 100+ sites (JSON list), concurrent, false-positive heuristics. Reachable ≠ owned.</li>
          <li><span className="text-foreground">email</span> — MX + SPF + DMARC, Gravatar MD5 probe, keyless breach-source hints/links.</li>
          <li><span className="text-foreground">domain</span> — RDAP (rdap.org), DNS A/AAAA/MX/TXT/NS, crt.sh Certificate Transparency, Wayback CDX first/last snapshot.</li>
          <li><span className="text-foreground">ip</span> — RDAP, reverse DNS (PTR), ASN/org, port hints via Shodan InternetDB (keyless).</li>
          <li><span className="text-foreground">phone</span> — E.164 parse (libphonenumber), carrier (prefix-based, not live HLR), region, timezone. Offline.</li>
          <li><span className="text-foreground">image</span> — EXIF/GPS, MD5/SHA-256 + perceptual hashes, reverse-image deep links.</li>
          <li><span className="text-foreground">metadata</span> — any URL: HTTP headers, TLS cert subject/issuer, tech fingerprint.</li>
        </ul>
        <p className="mt-1.5 text-xs text-muted-foreground">See <span className="mono">LIMITS.md</span> for which sources break, which need keys later, and legal notes. See <Link href="/tools" className="text-accent">/tools</Link> for the live catalog.</p>
      </section>

      <section>
        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Honesty model</h2>
        <ul className="ml-4 list-disc space-y-1 text-muted-foreground">
          <li><span className="text-foreground">confidence</span> is a subtle dot: <span className="dot dot-verified" /> verified (read directly from an authoritative source) vs <span className="dot dot-unverified" /> unverified (inferred / single-source / heuristic). Never a fake percentage.</li>
          <li><span className="text-foreground">No inference presented as fact.</span> Anything not directly verified is marked unverified. Absence of a finding ≠ absence of a fact.</li>
          <li>Timeouts, rate-limits (429), captchas, empty results, and malformed responses are surfaced, not hidden; a module that times out returns partial results plus a marker.</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Architecture</h2>
        <p className="text-muted-foreground">
          Next.js 14 (App Router) + TypeScript + Tailwind + shadcn/ui frontend; FastAPI + pydantic v2 + httpx (async) backend; SQLite via SQLModel;
          in-process asyncio task runner with per-module concurrency caps; no auth; bound to 127.0.0.1; docker-compose (web + api + one volume);
          no paid API keys. <span className="mono">app/modules/</span> = one file per module; a <span className="mono">ToolRegistry</span> auto-discovers them.
        </p>
      </section>

      <section className="rounded-lg border border-border p-3">
        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Legal & OPSEC</h2>
        <ul className="ml-4 list-disc space-y-1 text-xs text-muted-foreground">
          <li><span className="text-foreground">Authorized use only.</span> Only investigate targets you have explicit permission to investigate. OSINT on people can carry legal and ethical duties (privacy law, data-protection regimes, terms of service of queried sites, computer-misuse laws).</li>
          <li><span className="text-foreground">No auth, local-only.</span> Binds to 127.0.0.1. Anyone with shell access to this machine can read the case database and stored raw responses. Do not expose it on a network.</li>
          <li><span className="text-foreground">Secrets.</span> All outbound requests go through the backend; never from the browser. No paid keys are required; if you later add keys, keep them server-side and out of logs/exports. recon.local itself never sends your data anywhere except the keyless public sources it queries.</li>
          <li><span className="text-foreground">Stored data.</span> Raw responses are stored locally truncated to 64 KB; cases persist in SQLite on the local volume. Delete cases and clear cache when done. Some sources log queries server-side outside your control.</li>
          <li><span className="text-foreground">Not a forensic tool.</span> Results may be incomplete, stale, rate-limited, or wrong. Verify independently. Not legal advice.</li>
          <li><span className="text-foreground">Kill switch.</span> Aborts all in-flight modules and blocks new outbound work until reset.</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Keyboard</h2>
        <p className="mono text-xs text-muted-foreground"><kbd className="kbd">/</kbd> focus search · <kbd className="kbd">↵</kbd> run · <kbd className="kbd">esc</kbd> blur · <kbd className="kbd">g c</kbd> cases · <kbd className="kbd">g t</kbd> tools · <kbd className="kbd">g ,</kbd> settings · <kbd className="kbd">g h</kbd> home</p>
      </section>
    </div>
  );
}
