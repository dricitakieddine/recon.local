"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, Database, KeyRound, Loader2, Search, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkPassword, SOURCE_INFO } from "@/lib/osint";

const CATEGORIES = [...new Set(SOURCE_INFO.map((source) => source.category))].sort();

export default function ToolsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [hashInput, setHashInput] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [checking, setChecking] = useState(false);
  const [passwordResult, setPasswordResult] = useState<{ count: number; prefix: string } | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return SOURCE_INFO.filter((source) => {
      if (category && source.category !== category) return false;
      if (!needle) return true;
      return `${source.name} ${source.description} ${source.provider} ${source.category} ${source.types.join(" ")}`
        .toLowerCase()
        .includes(needle);
    });
  }, [query, category]);

  async function hashText() {
    if (!hashInput) return;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(hashInput));
    setHash(Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join(""));
  }

  async function copyHash() {
    if (!hash) return;
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard blocked */
    }
  }

  async function check() {
    if (!password) return;
    setChecking(true);
    setPasswordError(null);
    setPasswordResult(null);
    try {
      setPasswordResult(await checkPassword(password));
    } catch {
      setPasswordError("Pwned Passwords is unavailable. Nothing was sent except a SHA-1 prefix.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="eyebrow flex items-center gap-2">
          <Database className="h-3 w-3 text-accent" /> osint tools
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Know exactly what each source does.</h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
              {SOURCE_INFO.length} public keyless sources, their selector coverage and honest limitations. All run from your
              browser. Nothing is proxied through VEYLSINT.
            </p>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {SOURCE_INFO.length} sources · {CATEGORIES.length} categories
          </span>
        </div>
      </header>

      {/* local utilities */}
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-accent" />
            <h2 className="text-[12px] font-medium">SHA-256 text hash</h2>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
            Computed locally with WebCrypto. Useful for comparing indicators without sharing the original value.
          </p>
          <div className="mt-2 flex gap-2">
            <Input
              value={hashInput}
              onChange={(event) => setHashInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") hashText();
              }}
              placeholder="Text or indicator to hash"
              className="h-8 font-mono text-xs"
              aria-label="Text to hash"
            />
            <Button size="sm" className="h-8" onClick={hashText} disabled={!hashInput}>hash</Button>
          </div>
          {hash && (
            <div className="mt-2 flex items-start gap-2 rounded border border-border/60 bg-muted/20 p-2">
              <code className="mono break-all text-[10px] text-foreground/90">{hash}</code>
              <Button variant="ghost" size="icon" className="h-5 w-5 shrink-0" onClick={copyHash} aria-label="Copy hash">
                {copied ? <Check className="h-3 w-3 text-accent" /> : <Copy className="h-3 w-3" />}
              </Button>
            </div>
          )}
        </section>

        <section className="panel p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h2 className="text-[12px] font-medium">Private password exposure check</h2>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
            SHA-1 is computed locally; only the first five characters are sent to the Pwned Passwords k-anonymity range API.
          </p>
          <div className="mt-2 flex gap-2">
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") check();
              }}
              placeholder="Password to check"
              className="h-8 font-mono text-xs"
              aria-label="Password to check"
              autoComplete="off"
            />
            <Button size="sm" className="h-8" onClick={check} disabled={!password || checking}>
              {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "check"}
            </Button>
          </div>
          {passwordResult && (
            <p className={`mt-2 rounded border px-2 py-1.5 text-[10.5px] ${passwordResult.count > 0 ? "border-destructive/35 bg-destructive/10 text-destructive" : "border-accent/30 bg-accent-soft/40 text-accent"}`}>
              {passwordResult.count > 0
                ? `Seen ${passwordResult.count.toLocaleString()} times in public breach corpora. Do not reuse it.`
                : "No match in the Pwned Passwords corpus. This is not a guarantee of safety."}
              <span className="ml-1 font-mono text-[9px] opacity-70">prefix {passwordResult.prefix}</span>
            </p>
          )}
          {passwordError && <p className="mt-2 text-[10.5px] text-destructive">{passwordError}</p>}
        </section>
      </div>

      {/* catalog */}
      <section className="mt-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter sources…"
              aria-label="Filter sources"
              className="h-8 w-64 pl-8 text-xs"
            />
          </div>
          <button onClick={() => setCategory(null)} className="chip" data-on={category === null}>all</button>
          {CATEGORIES.map((item) => (
            <button key={item} onClick={() => setCategory(item === category ? null : item)} className="chip" data-on={category === item}>
              {item}
            </button>
          ))}
          <span className="ml-auto font-mono text-[10px] text-muted-foreground">{filtered.length} shown</span>
        </div>

        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((source) => (
            <article key={source.key} className="panel p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-foreground">{source.name}</p>
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">{source.provider}</p>
                </div>
                <Badge variant="accent" className="shrink-0 font-mono text-[8.5px]">{source.category}</Badge>
              </div>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted-foreground">{source.description}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {source.types.map((type) => (
                  <Badge key={type} variant="secondary" className="font-mono text-[8.5px]">{type}</Badge>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[8.5px] uppercase tracking-[0.08em]">
                <span className="flex items-center gap-1 text-accent"><span className="dot dot-verified" /> keyless</span>
                {source.browser && <span className="text-muted-foreground">browser</span>}
                {source.backend && <span className="text-muted-foreground">backend mirror</span>}
                {source.optionalKey && <span className="text-[#fbbf24]">optional key</span>}
              </div>
              {source.notes && <p className="mt-1.5 text-[9.5px] leading-relaxed text-muted-foreground/80">{source.notes}</p>}
              <div className="mt-2 flex items-center gap-2 border-t border-border/50 pt-1.5">
                <a href={source.homepage} target="_blank" rel="noopener noreferrer" className="text-[9.5px] text-accent/90 hover:underline">
                  source home ↗
                </a>
                <Link href={`/search?type=${source.types[0]}`} className="ml-auto text-[9.5px] text-muted-foreground hover:text-accent">
                  run →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
