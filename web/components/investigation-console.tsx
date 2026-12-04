"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Download,
  FileText,
  FolderPlus,
  Loader2,
  Search,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FindingsPanel } from "@/components/findings-panel";
import { Badge } from "@/components/ui/badge";
import { detectSelector, normalizeQuery, runInvestigation, sourcesForType } from "@/lib/osint";
import { createCaseFromInvestigation, saveInvestigation } from "@/lib/store";
import { exportInvestigation } from "@/lib/export";
import type { Finding, Investigation, SelectorType, SourceState } from "@/lib/types";
import { cn } from "@/lib/utils";

const ALL_TYPES: SelectorType[] = ["domain", "ip", "email", "username", "phone", "url", "name", "query"];

const TYPE_LABEL: Record<string, string> = {
  domain: "domain",
  ip: "IP",
  email: "email",
  username: "username",
  phone: "phone",
  url: "URL",
  name: "person / name",
  query: "free query",
};

export interface InvestigationConsoleProps {
  title: string;
  eyebrow?: string;
  description: string;
  defaultType?: SelectorType;
  fixedType?: SelectorType;
  allowedSources?: string[];
  allowedTypes?: SelectorType[];
  placeholder?: string;
  examples?: Array<{ label: string; query: string; type?: SelectorType }>;
  extraTools?: React.ReactNode;
  compactHeader?: boolean;
}

export function InvestigationConsole({
  title,
  eyebrow = "Investigation workspace",
  description,
  defaultType = "domain",
  fixedType,
  allowedSources,
  allowedTypes,
  placeholder,
  examples = [],
  extraTools,
  compactHeader = false,
}: InvestigationConsoleProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<SelectorType>(fixedType || defaultType);
  const [locked, setLocked] = useState(Boolean(fixedType));
  const [selected, setSelected] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [sourceRuns, setSourceRuns] = useState<SourceState[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [investigation, setInvestigation] = useState<Investigation | null>(null);
  const [showSources, setShowSources] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const startedRef = useRef(0);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const allowedKey = (allowedSources || []).join(",");
  const types = (allowedTypes || ALL_TYPES).filter((item) => !fixedType || item === fixedType);

  const applicable = useMemo(
    () => sourcesForType(type).filter((source) => !allowedSources || allowedSources.includes(source.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [type, allowedKey]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    const t = params.get("type") as SelectorType | null;
    if (q) setQuery(q);
    if (t && (ALL_TYPES.includes(t) || t === "image")) {
      if (!fixedType) {
        setType(t);
        setLocked(true);
      }
    }
  }, [fixedType]);

  useEffect(() => {
    if (fixedType) return;
    if (locked) return;
    if (!query.trim()) {
      setType(defaultType);
      return;
    }
    const timer = setTimeout(() => setType(detectSelector(query)), 240);
    return () => clearTimeout(timer);
  }, [query, locked, fixedType, defaultType]);

  useEffect(() => {
    setSelected((previous) => {
      const keys = applicable.map((source) => source.key);
      const kept = previous.filter((key) => keys.includes(key));
      return kept.length ? kept : keys;
    });
  }, [applicable]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setElapsed(Date.now() - startedRef.current), 200);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function chooseType(next: SelectorType) {
    setType(next);
    setLocked(true);
  }

  function autoDetect() {
    setLocked(false);
    setType(detectSelector(query));
  }

  function toggleSource(key: string) {
    setSelected((previous) => (previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key]));
  }

  async function run() {
    const value = query.trim();
    if (!value || running) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    setNotice(null);
    setFindings([]);
    setInvestigation(null);
    setElapsed(0);
    startedRef.current = Date.now();
    setSourceRuns(
      applicable.map((source) => ({
        key: source.key,
        name: source.name,
        status: "idle" as const,
        count: 0,
      }))
    );

    try {
      const keys = selected.length ? selected : applicable.map((source) => source.key);
      const result = await runInvestigation(value, type, keys, {
        signal: controller.signal,
        onFinding: (finding) => setFindings((previous) => [...previous, finding]),
        onSource: (state) => {
          setSourceRuns((previous) => {
            const index = previous.findIndex((item) => item.key === state.key);
            if (index < 0) return [...previous, state];
            const next = [...previous];
            next[index] = { ...state };
            return next;
          });
        },
      });
      setInvestigation(result);
      saveInvestigation(result);
      setNotice(
        `${result.status === "stopped" ? "Stopped" : "Investigation complete"} · ${result.findings.length} findings · ${result.durationMs ?? 0}ms · saved locally`
      );
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Investigation failed.");
    } finally {
      setRunning(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
    setRunning(false);
    setNotice("Stopped. Partial findings remain available and are saved when the run settles.");
  }

  function currentInvestigation(): Investigation {
    if (investigation) return investigation;
    return {
      id: `live_${startedRef.current || Date.now()}`,
      query: normalizeQuery(query, type),
      type,
      createdAt: new Date(startedRef.current || Date.now()).toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: elapsed,
      findings,
      sources: selected,
      sourceRuns,
      notes: "",
      status: "complete",
      mode: "browser",
    };
  }

  function addCase() {
    const current = currentInvestigation();
    if (!current.findings.length) return;
    const caseInfo = createCaseFromInvestigation(current);
    setNotice(`Case #${caseInfo.id} created with ${caseInfo.findings?.length ?? 0} findings.`);
    router.push(`/case?id=${caseInfo.id}`);
  }

  function download(format: "json" | "csv" | "html") {
    const current = currentInvestigation();
    if (!current.findings.length) return;
    exportInvestigation(current, format);
  }

  const displayFindings = investigation?.findings ?? findings;
  const doneCount = sourceRuns.filter((state) => ["ok", "error", "stopped"].includes(state.status)).length;
  const progress = sourceRuns.length ? Math.round((doneCount / sourceRuns.length) * 100) : 0;
  const verified = displayFindings.filter((finding) => finding.confidence === "verified").length;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <header className={cn("mb-5", compactHeader && "mb-3")}>
        <p className="eyebrow flex items-center gap-2">
          <Terminal className="h-3 w-3 text-accent" /> {eyebrow}
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{description}</p>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <span className="dot dot-verified" /> keyless engine
          </div>
        </div>
      </header>

      <section className="panel relative overflow-hidden p-3 sm:p-4">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/40 to-transparent" />
        <div className="flex flex-col gap-2 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") run();
                if (event.key === "Escape") (event.target as HTMLInputElement).blur();
              }}
              placeholder={placeholder || "Enter a selector — domain, IP, email, username, phone or URL…"}
              aria-label="Investigation selector"
              spellCheck={false}
              autoComplete="off"
              className="h-12 w-full rounded-md border border-border/90 bg-background/70 pl-10 pr-10 font-mono text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-accent/45"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear selector"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {running ? (
            <Button variant="destructive" size="lg" onClick={stop} className="h-12 gap-2">
              <Square className="h-3.5 w-3.5 fill-current" /> stop
            </Button>
          ) : (
            <Button size="lg" onClick={run} disabled={!query.trim()} className="h-12 gap-2 bg-accent text-accent-foreground hover:bg-accent/90">
              run investigation <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="label">type</span>
          {!fixedType && (
            <button onClick={autoDetect} className="chip" data-on={!locked} title="Auto-detect from the selector">
              auto {locked ? "" : `· ${TYPE_LABEL[type] || type}`}
            </button>
          )}
          {types.map((item) => (
            <button key={item} onClick={() => chooseType(item)} className="chip" data-on={type === item} aria-pressed={type === item}>
              {TYPE_LABEL[item] || item}
            </button>
          ))}
          {fixedType && <Badge variant="accent" className="font-mono text-[10px]">{TYPE_LABEL[fixedType] || fixedType}</Badge>}
        </div>

        <div className="mt-3 border-t border-border/60 pt-3">
          <button className="mb-2 flex items-center gap-2 text-left" onClick={() => setShowSources((value) => !value)}>
            <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !showSources && "-rotate-90")} />
            <span className="label">sources</span>
            <span className="font-mono text-[10px] text-muted-foreground">{selected.length}/{applicable.length} selected</span>
            <span className="ml-auto flex gap-2 text-[10px] text-muted-foreground">
              <span onClick={(event) => { event.stopPropagation(); setSelected(applicable.map((source) => source.key)); }} className="hover:text-accent">all</span>
              <span onClick={(event) => { event.stopPropagation(); setSelected([]); }} className="hover:text-accent">none</span>
            </span>
          </button>
          {showSources && (
            <div className="flex flex-wrap gap-1.5">
              {applicable.length === 0 && <span className="text-xs text-muted-foreground">No browser source accepts this selector type.</span>}
              {applicable.map((source) => (
                <button
                  key={source.key}
                  onClick={() => toggleSource(source.key)}
                  className="chip"
                  data-on={selected.includes(source.key)}
                  title={source.description}
                  aria-pressed={selected.includes(source.key)}
                >
                  {source.name}
                  {source.optionalKey && <span className="opacity-60">· key optional</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {examples.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <span className="label">try</span>
            {examples.map((example) => (
              <button
                key={example.label}
                onClick={() => {
                  setQuery(example.query);
                  if (example.type && !fixedType) {
                    setType(example.type);
                    setLocked(true);
                  }
                }}
                className="chip border-dashed"
              >
                {example.label} <span className="font-mono opacity-60">{example.query}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {notice && (
        <p className="mt-3 flex items-center gap-2 rounded-md border border-accent/25 bg-accent-soft/40 px-3 py-2 text-xs text-accent">
          <CheckCircle2 className="h-3.5 w-3.5" /> {notice}
        </p>
      )}
      {error && <p className="mt-3 rounded-md border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}

      {(running || sourceRuns.length > 0) && (
        <section className="mt-3 panel p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="label flex items-center gap-1.5">
              {running ? <Loader2 className="h-3 w-3 animate-spin text-accent" /> : <Activity className="h-3 w-3 text-accent" />}
              {running ? "collecting evidence" : "source report"}
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {doneCount}/{sourceRuns.length} sources · {displayFindings.length} findings · {verified} verified · {(elapsed / 1000).toFixed(1)}s
            </span>
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">{progress}%</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-accent/80 transition-all duration-500" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {sourceRuns.map((state) => (
              <div key={state.key} className="flex items-center gap-2 rounded border border-border/50 bg-muted/20 px-2 py-1.5">
                <span
                  className={cn(
                    "dot",
                    state.status === "ok" ? "dot-verified" : state.status === "running" ? "bg-accent animate-pulse" : state.status === "error" ? "bg-destructive" : "dot-unverified"
                  )}
                />
                <span className="truncate text-[10.5px] text-foreground/80">{state.name}</span>
                <span className="ml-auto font-mono text-[9.5px] text-muted-foreground">
                  {state.status === "running" ? "…" : state.status === "error" ? "unavailable" : state.count}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {extraTools}

      <div ref={resultsRef} className="mt-4 scroll-mt-20">
        <FindingsPanel
          findings={displayFindings}
          emptyTitle={running ? "Collecting attributed evidence…" : "Awaiting a selector."}
          emptyHint={
            running
              ? "Sources stream results as they return. Every row keeps its own source URL and fetch time."
              : "Run an investigation to query genuinely keyless public sources. No API key, account or upload is required."
          }
          actions={
            displayFindings.length > 0 ? (
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={addCase}>
                  <FolderPlus className="h-3 w-3" /> case
                </Button>
                <Button variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={() => download("json")} title="Download JSON">
                  <Download className="h-3 w-3" /> JSON
                </Button>
                <Button variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={() => download("csv")} title="Download CSV">
                  <Download className="h-3 w-3" /> CSV
                </Button>
                <Button variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={() => download("html")} title="Open printable HTML report">
                  <FileText className="h-3 w-3" /> report
                </Button>
              </div>
            ) : null
          }
        />
      </div>

      <p className="mt-4 text-center font-mono text-[10px] text-muted-foreground/70">
        Enter to run · Esc to blur · every finding keeps its source URL and fetch time · absence of a result is not proof of absence.
      </p>
    </div>
  );
}
