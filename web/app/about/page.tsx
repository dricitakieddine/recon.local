import Link from "next/link";
import { BrandMark } from "@/components/brand";
import { Badge } from "@/components/ui/badge";

export const metadata = {
  title: "About",
  description: "How VEYLSINT works, what it will not do, and the legal boundary of open-source intelligence.",
};

const SOURCE_GROUPS = [
  {
    title: "Infrastructure & registration",
    items: [
      "Cloudflare DNS-over-HTTPS — A, AAAA, MX, TXT, NS, CNAME, CAA, SOA, PTR, SPF and DMARC",
      "RDAP.net — registration events, status, nameservers and responsible entities",
      "Shodan InternetDB — keyless banner observations for an IP",
      "ipwho.is — country, region, city, coordinates and ASN/ISP",
    ],
  },
  {
    title: "Profiles & public record",
    items: [
      "GitHub REST API — public profile and repository facts",
      "Wikipedia API — encyclopedic search",
      "OpenAlex — scholarly authors and works",
      "Hacker News (Algolia) — public stories and discussion",
      "Internet Archive — Wayback availability, CDX and archive search",
    ],
  },
  {
    title: "Security & communications",
    items: [
      "AlienVault OTX — public pulses, reputation and passive DNS",
      "Have I Been Pwned — manual account lookup and the public breach catalog",
      "Pwned Passwords — private k-anonymity range check",
      "libphonenumber — offline E.164 validation and formatting",
    ],
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-[1000px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="panel relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent" />
        <div className="flex items-center gap-3">
          <BrandMark size={44} />
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.34em] text-accent">VEYLSINT</p>
            <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-muted-foreground">the world of open intelligence</p>
          </div>
        </div>
        <h1 className="mt-5 max-w-2xl text-2xl font-semibold leading-tight tracking-[-0.03em] sm:text-3xl">
          A static-first OSINT workstation that refuses to invent evidence.
        </h1>
        <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
          VEYLSINT queries genuinely keyless public sources from your browser, attributes every finding to its origin and
          keeps the workspace on your machine. It is a research aid, not a people-search product and not a forensic tool.
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <Badge variant="accent" className="font-mono text-[9px]">no account</Badge>
          <Badge variant="accent" className="font-mono text-[9px]">no API key</Badge>
          <Badge variant="accent" className="font-mono text-[9px]">no upload</Badge>
          <Badge variant="secondary" className="font-mono text-[9px]">GitHub Pages compatible</Badge>
        </div>
      </header>

      <section className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="panel p-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Honesty model</h2>
          <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-muted-foreground">
            <li className="flex gap-2">
              <span className="dot dot-verified mt-1.5 shrink-0" />
              <span><strong className="text-foreground/90">Verified</strong> — the value was read directly from the named authoritative source.</span>
            </li>
            <li className="flex gap-2">
              <span className="dot dot-unverified mt-1.5 shrink-0" />
              <span><strong className="text-foreground/90">Unverified</strong> — third-party enrichment, a search match, inference, or a manual verification link.</span>
            </li>
            <li><strong className="text-foreground/90">No fake statistics.</strong> VEYLSINT does not display invented confidence percentages or “risk scores”.</li>
            <li><strong className="text-foreground/90">No invented relationships.</strong> The graph draws only findings that were collected, with the source that produced them.</li>
            <li><strong className="text-foreground/90">Absence is not proof.</strong> A missing result means the source returned nothing, not that the fact does not exist.</li>
            <li><strong className="text-foreground/90">Unavailable sources are reported.</strong> They never produce fabricated rows.</li>
          </ul>
        </div>

        <div className="panel p-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Architecture</h2>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <li><strong className="text-foreground/90">Public build:</strong> Next.js static export on GitHub Pages. The browser engine queries CORS-enabled public APIs; investigations, cases and prefs use localStorage.</li>
            <li><strong className="text-foreground/90">Self-hosted mode:</strong> the original FastAPI + SQLite backend remains in <span className="mono">api/</span> with its module runner, rate limiting, caching and export endpoints.</li>
            <li><strong className="text-foreground/90">Optional attach:</strong> add a backend URL and token in Settings at runtime. Nothing is baked into the build.</li>
            <li><strong className="text-foreground/90">No secrets in Git:</strong> the public build contains no API keys. Optional services stay server-side.</li>
          </ul>
          <div className="mt-3 rounded border border-border/60 bg-muted/20 p-2.5 text-[10px] leading-relaxed text-muted-foreground">
            Source code, self-hosting instructions and the API reference live in the repository README and{" "}
            <span className="mono">docs/</span>.
          </div>
        </div>
      </section>

      <section className="mt-4">
        <div className="mb-2 flex items-end justify-between">
          <div>
            <p className="eyebrow">source map</p>
            <h2 className="mt-1 text-base font-semibold tracking-tight">What is actually queried</h2>
          </div>
          <Link href="/tools" className="text-[10px] text-muted-foreground hover:text-accent">live catalog →</Link>
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          {SOURCE_GROUPS.map((group) => (
            <div key={group.title} className="panel p-3.5">
              <p className="text-[11.5px] font-medium text-foreground">{group.title}</p>
              <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-muted-foreground">
                {group.items.map((item) => (
                  <li key={item} className="flex gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/70" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-4 panel border-destructive/20 p-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-destructive/90">Legal &amp; ethical boundary</h2>
        <ul className="mt-2 space-y-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
          <li><strong className="text-foreground/90">Authorized use only.</strong> Investigate targets only when you have a lawful basis and permission. OSINT on people can trigger privacy, data-protection and harassment laws.</li>
          <li><strong className="text-foreground/90">Public does not mean fair game.</strong> Respect the terms of service of every queried site and do not use VEYLSINT to stalk, dox, harass or discriminate.</li>
          <li><strong className="text-foreground/90">Third parties see your queries.</strong> Each keyless source receives the selector you search. Some log requests outside your control.</li>
          <li><strong className="text-foreground/90">Not legal advice.</strong> Results may be incomplete, stale, rate-limited or wrong. Verify independently before acting.</li>
          <li><strong className="text-foreground/90">No dark-web claims.</strong> VEYLSINT has no dark-web coverage and will not pretend otherwise.</li>
        </ul>
      </section>

      <section className="mt-4 panel p-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Keyboard</h2>
        <p className="mt-2 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
          <kbd className="kbd">⌘K</kbd> or <kbd className="kbd">/</kbd> focus global search · <kbd className="kbd">↵</kbd> run ·
          <kbd className="kbd">esc</kbd> blur · <kbd className="kbd">tab</kbd> move through controls
        </p>
      </section>
    </div>
  );
}
