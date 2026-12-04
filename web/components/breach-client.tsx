"use client";

import { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InvestigationConsole } from "@/components/investigation-console";
import { checkPassword } from "@/lib/osint";

export function BreachClient() {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ count: number; prefix: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    if (!password) return;
    setChecking(true);
    setError(null);
    setResult(null);
    try {
      setResult(await checkPassword(password));
    } catch {
      setError("The Pwned Passwords range service is unavailable. Nothing was sent except a SHA-1 prefix.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <InvestigationConsole
      eyebrow="Breach intelligence"
      title="Check exposure without inventing it."
      description="VEYLSINT opens the authoritative Have I Been Pwned account page for an email and offers a private password range check. Automated email breach enumeration requires a paid HIBP API key and belongs on a self-hosted backend, never in a static page."
      fixedType="email"
      allowedSources={["breach", "dns", "rdap"]}
      placeholder="analyst@example.com"
      examples={[{ label: "example", query: "analyst@example.com" }]}
      extraTools={
        <div className="mt-3 grid gap-3 lg:grid-cols-[1.15fr_.85fr]">
          <section className="panel p-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-accent" />
              <p className="text-[12px] font-medium">Private password exposure check</p>
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
              Your password is hashed locally with SHA-1. Only the first five hash characters are sent to the
              Pwned Passwords k-anonymity range API. The password itself never leaves this browser.
            </p>
            <div className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <input
                  type={visible ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") check();
                  }}
                  placeholder="Password to check privately"
                  aria-label="Password to check"
                  autoComplete="off"
                  className="h-9 w-full rounded-md border border-border bg-background/70 px-3 pr-10 font-mono text-xs outline-none focus:border-accent/40"
                />
                <button
                  type="button"
                  onClick={() => setVisible((value) => !value)}
                  aria-label={visible ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <Button onClick={check} disabled={!password || checking} className="gap-1.5">
                {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                check
              </Button>
            </div>
            {result && (
              <div className={`mt-3 rounded border px-3 py-2 text-[11px] ${result.count > 0 ? "border-destructive/35 bg-destructive/10 text-destructive" : "border-accent/30 bg-accent-soft/40 text-accent"}`}>
                {result.count > 0 ? (
                  <span className="flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    This password appears <strong className="mx-1">{result.count.toLocaleString()}</strong> times in public breach corpora. Do not reuse it. Set a unique password and enable MFA.
                  </span>
                ) : (
                  <span className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    No match in the Pwned Passwords corpus. This is not a guarantee of safety; use a password manager and MFA.
                  </span>
                )}
                <p className="mt-1 font-mono text-[9px] opacity-70">range prefix {result.prefix} · checked {new Date().toLocaleTimeString()}</p>
              </div>
            )}
            {error && <p className="mt-2 text-[10.5px] text-destructive">{error}</p>}
          </section>

          <section className="panel p-4">
            <div className="flex items-center gap-2">
              <ShieldQuestion className="h-4 w-4 text-muted-foreground" />
              <p className="text-[12px] font-medium">What VEYLSINT will not do</p>
            </div>
            <ul className="mt-2 space-y-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
              <li>• It will not invent a breach result when HIBP is unavailable.</li>
              <li>• It will not query a paid breach API from a public static page.</li>
              <li>• It will not ask for your password, email credentials or session cookies.</li>
              <li>• It will not claim dark-web coverage it cannot evidence.</li>
            </ul>
            <div className="mt-3 rounded border border-border/60 bg-muted/20 p-2">
              <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">authoritative sources</p>
              <div className="mt-1 flex flex-col gap-0.5 text-[10px]">
                <a href="https://haveibeenpwned.com/account/" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">haveibeenpwned.com/account</a>
                <a href="https://haveibeenpwned.com/PwnedWebsites" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">HIBP breach catalog</a>
                <a href="https://haveibeenpwned.com/API/Key" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">HIBP API key (optional)</a>
              </div>
            </div>
          </section>
        </div>
      }
    />
  );
}
