"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Database,
  Loader2,
  Monitor,
  Plug,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  getBackendBase,
  getBackendToken,
  setBackendBase,
  setBackendToken,
  testBackend,
} from "@/lib/backend";
import {
  clearAllLocalData,
  loadCases,
  loadInvestigations,
  loadPrefs,
  savePrefs,
} from "@/lib/store";
import type { Prefs } from "@/lib/types";

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [base, setBase] = useState("");
  const [token, setToken] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [counts, setCounts] = useState({ investigations: 0, cases: 0, findings: 0 });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setPrefs(loadPrefs());
    setBase(getBackendBase());
    setToken(getBackendToken());
    const investigations = loadInvestigations();
    const cases = loadCases();
    setCounts({
      investigations: investigations.length,
      cases: cases.length,
      findings: cases.reduce((sum, item) => sum + item.finding_count, 0),
    });
  }, []);

  function patch(next: Partial<Prefs>) {
    if (!prefs) return;
    const updated = { ...prefs, ...next };
    setPrefs(updated);
    savePrefs(updated);
    if (next.theme) {
      const root = document.documentElement;
      root.classList.toggle("light", next.theme === "light");
      root.classList.toggle("dark", next.theme !== "light");
      window.localStorage.setItem("veylsint.theme", next.theme);
    }
    if (next.reduceMotion !== undefined) {
      document.documentElement.classList.toggle("reduce-motion", next.reduceMotion);
    }
    window.dispatchEvent(new Event("veylsint:prefs"));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1200);
  }

  async function test() {
    setTesting(true);
    setTestResult(null);
    const result = await testBackend(base, token);
    setTestResult(result);
    setTesting(false);
  }

  function attach() {
    setBackendBase(base);
    setBackendToken(token);
    test();
  }

  function detach() {
    setBackendBase("");
    setBackendToken("");
    setBase("");
    setToken("");
    setTestResult(null);
  }

  function wipe() {
    if (!window.confirm("Delete all local investigations, cases, notes and preferences from this browser? This cannot be undone.")) return;
    clearAllLocalData();
    setCounts({ investigations: 0, cases: 0, findings: 0 });
    setPrefs(loadPrefs());
  }

  if (!prefs) {
    return <div className="mx-auto max-w-2xl px-4 py-16 text-center text-xs text-muted-foreground">loading settings…</div>;
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="eyebrow flex items-center gap-2"><Monitor className="h-3 w-3 text-accent" /> settings</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Local-first by default.</h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
            The public build needs no account and no key. Preferences and workspace data stay in this browser. Attaching a
            self-hosted FastAPI is optional and always your choice.
          </p>
        </div>
        {saved && <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">saved</span>}
      </header>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Appearance &amp; motion</h2>
          <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs">Theme</Label>
                <p className="text-[10px] text-muted-foreground">Obsidian dark is the default. Light remains readable.</p>
              </div>
              <select
                value={prefs.theme}
                onChange={(event) => patch({ theme: event.target.value as Prefs["theme"] })}
                className="h-8 rounded border border-input bg-background px-2 text-xs"
              >
                <option value="dark">dark</option>
                <option value="light">light</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs">Reduce motion</Label>
                <p className="text-[10px] text-muted-foreground">Stops the matrix veil, drifting nodes and scan line.</p>
              </div>
              <Switch checked={prefs.reduceMotion} onCheckedChange={(value) => patch({ reduceMotion: value })} />
            </div>
          </div>
          <div className="mt-4 rounded border border-border/60 bg-muted/20 p-2.5">
            <p className="flex items-center gap-1.5 text-[10px] text-accent"><ShieldCheck className="h-3 w-3" /> Accessibility</p>
            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
              Focus rings, keyboard navigation and the OS-level <span className="mono">prefers-reduced-motion</span> setting
              are respected even if this switch is off.
            </p>
          </div>
        </section>

        <section className="panel p-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Reports &amp; exports</h2>
          <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">
            Cases and investigations can be exported at any time from the case file or workspace as:
          </p>
          <ul className="mt-2 space-y-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
            <li><strong className="text-foreground/90">JSON</strong> — complete structured record for tooling.</li>
            <li><strong className="text-foreground/90">CSV</strong> — findings for spreadsheets and triage.</li>
            <li><strong className="text-foreground/90">HTML</strong> — printable report with source URLs, fetch times and a methodology footer. Use browser print for PDF.</li>
          </ul>
          <p className="mt-3 rounded border border-border/60 bg-muted/20 p-2 text-[10px] leading-relaxed text-muted-foreground">
            Exports are generated locally. Review them before sharing: selectors, notes and source links may be sensitive.
          </p>
        </section>

        <section className="panel p-4 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <Plug className="h-3.5 w-3.5" /> Optional self-hosted backend
          </h2>
          <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">
            The public GitHub Pages build runs entirely in your browser. If you self-host the FastAPI service, attach it
            here for server-side modules, caching and SQLite case storage. The URL and token are saved in this browser only
            — never in the repository or the static build.
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
            <div className="space-y-1.5">
              <Label className="text-xs">Backend URL</Label>
              <Input
                value={base}
                onChange={(event) => setBase(event.target.value)}
                placeholder="http://127.0.0.1:8000"
                className="font-mono text-xs"
                spellCheck={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">APP_TOKEN (optional)</Label>
              <Input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="only if your backend sets APP_TOKEN"
                className="font-mono text-xs"
                autoComplete="off"
              />
            </div>
            <div className="flex gap-2">
              <Button size="sm" className="gap-1.5" onClick={attach} disabled={testing || !base.trim()}>
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />} attach
              </Button>
              {(getBackendBase() || base) && (
                <Button size="sm" variant="ghost" onClick={detach}>detach</Button>
              )}
            </div>
          </div>
          {testResult && (
            <p className={`mt-2 flex items-center gap-2 rounded border px-2.5 py-1.5 text-[10.5px] ${testResult.ok ? "border-accent/30 bg-accent-soft/40 text-accent" : "border-destructive/35 bg-destructive/10 text-destructive"}`}>
              <Activity className="h-3 w-3" /> {testResult.message}
            </p>
          )}
          <p className="mt-2 text-[9.5px] leading-relaxed text-muted-foreground/80">
            Cross-origin browsers require the backend CORS configuration to allow this origin. See
            <span className="mono"> docs/SELF-HOSTING.md</span> in the repository.
          </p>
        </section>

        <section className="panel p-4 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <Database className="h-3.5 w-3.5" /> Local data
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Badge variant="secondary" className="font-mono text-[10px]">{counts.investigations} investigations</Badge>
            <Badge variant="secondary" className="font-mono text-[10px]">{counts.cases} cases</Badge>
            <Badge variant="secondary" className="font-mono text-[10px]">{counts.findings} curated findings</Badge>
            <Button variant="outline" size="sm" className="ml-auto gap-1.5 text-destructive hover:text-destructive" onClick={wipe}>
              <Trash2 className="h-3.5 w-3.5" /> erase local data
            </Button>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
            Erasing clears investigations, cases, notes, tags, stars and preferences from this browser. Export anything you
            need first. VEYLSINT cannot recover deleted local data.
          </p>
        </section>
      </div>
    </div>
  );
}
