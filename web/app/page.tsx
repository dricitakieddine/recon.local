"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { FindingTable } from "@/components/finding-table";
import { ModuleSkeleton } from "@/components/skeleton-loader";
import { AddToCase } from "@/components/add-to-case";
import { KeyboardNav } from "@/components/keyboard-nav";
import { apiGet, searchStreamUrl } from "@/lib/api";
import { Finding, ModuleInfo, ModuleStatus, SelectorType } from "@/lib/types";

const SELECTOR_TYPES: SelectorType[] = ["username", "email", "domain", "ip", "phone", "image", "url"];

interface ModuleState {
  status: "idle" | "running" | ModuleStatus;
  findings: Finding[];
  error?: string;
  duration_ms?: number;
  partial?: boolean;
}

export default function SearchPage() {
  const [value, setValue] = useState("");
  const [detected, setDetected] = useState<SelectorType>("username");
  const [typeOverride, setTypeOverride] = useState<SelectorType | null>(null);
  const [modules, setModules] = useState<ModuleInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [active, setActive] = useState<Record<string, ModuleState>>({});
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [killEngaged, setKillEngaged] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const effectiveType = typeOverride ?? detected;

  // load module catalog
  useEffect(() => {
    apiGet<{ modules: ModuleInfo[] }>("/api/modules").then((r) => {
      setModules(r.modules);
      setSelected(r.modules.filter((m) => m.enabled).map((m) => m.key));
    }).catch(() => { /* backend down */ });
  }, []);

  // auto-detect selector type (debounced)
  useEffect(() => {
    if (!value.trim()) { setDetected("username"); return; }
    const id = setTimeout(() => {
      apiGet<{ type: SelectorType }>(`/api/detect?value=${encodeURIComponent(value)}`)
        .then((r) => setDetected(r.type))
        .catch(() => { /* ignore */ });
    }, 250);
    return () => clearTimeout(id);
  }, [value]);

  // applicable modules for current type + selection
  const applicable = useMemo(
    () => modules.filter((m) => m.enabled && m.selector_types.includes(effectiveType)),
    [modules, effectiveType]
  );
  const chosenModules = useMemo(
    () => applicable.filter((m) => selected.includes(m.key)).map((m) => m.key),
    [applicable, selected]
  );

  function toggleModule(key: string) {
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
  }

  function stop() {
    esRef.current?.close();
    esRef.current = null;
    setRunning(false);
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/kill`, { method: "POST" }).catch(() => {});
  }

  function run() {
    const q = value.trim();
    if (!q || running) return;
    esRef.current?.close();
    setNotice(null);
    setKillEngaged(false);
    const initState: Record<string, ModuleState> = {};
    for (const k of chosenModules) initState[k] = { status: "running", findings: [] };
    setActive(initState);
    setRunning(true);

    const url = searchStreamUrl(q, effectiveType, chosenModules);
    const es = new EventSource(url);
    esRef.current = es;

    es.addEventListener("notice", (e) => setNotice(JSON.parse((e as MessageEvent).data).message));
    es.addEventListener("module_start", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setActive((a) => ({ ...a, [d.module]: { status: "running", findings: a[d.module]?.findings ?? [] } }));
    });
    es.addEventListener("finding", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      const f = d.finding as Finding;
      setActive((a) => {
        const cur = a[d.module] ?? { status: "running" as const, findings: [] };
        return { ...a, [d.module]: { ...cur, findings: [...cur.findings, f] } };
      });
    });
    es.addEventListener("module_done", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setActive((a) => ({
        ...a,
        [d.module]: { status: d.status as ModuleStatus, findings: d.findings ?? a[d.module]?.findings ?? [], error: d.error ?? undefined, duration_ms: d.duration_ms, partial: d.partial },
      }));
    });
    es.addEventListener("killed", () => setKillEngaged(true));
    es.addEventListener("search_done", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setKillEngaged(!!d.kill_engaged);
    });
    es.addEventListener("stream_closed", () => { es.close(); esRef.current = null; setRunning(false); });
    es.addEventListener("error", () => { /* EventSource retries; ignore transient */ });
  }

  useEffect(() => () => { esRef.current?.close(); }, []);

  const allFindings: Finding[] = useMemo(() => Object.values(active).flatMap((m) => m.findings), [active]);
  const moduleOrder = chosenModules.length ? chosenModules : Object.keys(active);

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4">
      <KeyboardNav searchSelector="#main-search" />

      {/* search bar */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="main-search"
              ref={inputRef}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") run(); if (e.key === "Escape") (e.target as HTMLElement).blur(); }}
              placeholder="selector: username · email · domain · IP · phone · image · URL   (press / to focus, Enter to run)"
              className="h-12 pl-9 pr-9 font-mono text-base"
              aria-label="Selector"
              spellCheck={false}
              autoComplete="off"
            />
            {value && (
              <button onClick={() => setValue("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Clear">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {running ? (
            <Button variant="destructive" size="lg" onClick={stop} className="gap-1.5">stop</Button>
          ) : (
            <Button size="lg" onClick={run} disabled={!value.trim()} className="gap-1.5">run <kbd className="kbd">↵</kbd></Button>
          )}
        </div>

        {/* selector type */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">type</span>
          <Badge variant="accent">auto: {detected}</Badge>
          <div className="flex flex-wrap gap-1">
            {SELECTOR_TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setTypeOverride(t === (typeOverride ?? detected) ? null : t)}
                className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${effectiveType === t ? "border-accent bg-accent-soft text-accent" : "border-border text-muted-foreground hover:text-foreground"}`}
              >{t}</button>
            ))}
          </div>
        </div>

        {/* module picker chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">modules</span>
          {applicable.length === 0 && <span className="text-xs text-muted-foreground">no enabled module accepts {effectiveType}</span>}
          {applicable.map((m) => {
            const on = selected.includes(m.key);
            return (
              <button
                key={m.key}
                onClick={() => toggleModule(m.key)}
                title={m.description}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${on ? "border-accent bg-accent-soft text-accent" : "border-border text-muted-foreground hover:text-foreground"}`}
                aria-pressed={on}
              >{m.name}</button>
            );
          })}
        </div>
      </div>

      {notice && <p className="mt-3 rounded border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">{notice}</p>}
      {killEngaged && <p className="mt-3 rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">kill switch engaged — in-flight modules aborted. Reset it in the top bar.</p>}

      {/* live results */}
      <div className="mt-4 space-y-3">
        {running && moduleOrder.filter((k) => active[k]?.status === "running" && (active[k]?.findings.length ?? 0) === 0).map((k) => <ModuleSkeleton key={k} name={k} />)}

        {allFindings.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="mono">{allFindings.length}</span> findings
                {running && <span className="dot dot-verified animate-pulse" />}
              </div>
              <AddToCase findings={allFindings} query={value} selectorType={effectiveType} modulesUsed={moduleOrder} />
            </div>
            <FindingTable findings={allFindings} />
          </div>
        )}

        {!running && allFindings.length === 0 && value && (
          <p className="rounded border border-border bg-muted px-3 py-6 text-center text-xs text-muted-foreground">
            No findings. Try another selector, enable modules, or check the kill switch.
          </p>
        )}

        {/* per-module status */}
        {moduleOrder.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {moduleOrder.map((k) => {
              const s = active[k];
              if (!s) return null;
              const cls = s.status === "ok" ? "text-accent" : s.status === "running" ? "text-muted-foreground" : s.status === "killed" ? "text-destructive" : "text-muted-foreground";
              return (
                <span key={k} className={`rounded border border-border px-2 py-0.5 text-[10px] mono ${cls}`}>
                  {k}: {s.status}{s.findings.length ? ` (${s.findings.length})` : ""}{s.partial ? " partial" : ""}
                </span>
              );
            })}
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-[11px] text-muted-foreground">
        keyboard: <span className="kbd">/</span> focus search · <span className="kbd">↵</span> run · <span className="kbd">g</span>+<span className="kbd">c</span> cases · <span className="kbd">g</span>+<span className="kbd">t</span> tools · <span className="kbd">?</span> about · <span className="kbd">esc</span> blur
      </p>
    </div>
  );
}
