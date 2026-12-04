"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  FileText,
  Save,
  Star,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfidenceDot } from "@/components/findings-panel";
import { CopyButton } from "@/components/copy-button";
import { exportCase } from "@/lib/export";
import {
  deleteStoredFinding,
  getCase,
  updateCase,
  updateStoredFinding,
} from "@/lib/store";
import type { CaseInfo, StoredFinding } from "@/lib/types";

type Tab = "grouped" | "timeline" | "starred";

export default function CasePage() {
  const [caseInfo, setCaseInfo] = useState<CaseInfo | null>(null);
  const [missing, setMissing] = useState(false);
  const [notes, setNotes] = useState("");
  const [notesDirty, setNotesDirty] = useState(false);
  const [tab, setTab] = useState<Tab>("grouped");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("id");
    const id = Number(raw);
    if (!raw || !Number.isFinite(id)) {
      setMissing(true);
      return;
    }
    const found = getCase(id);
    if (!found) {
      setMissing(true);
      return;
    }
    setCaseInfo(found);
    setNotes(found.notes || "");
  }, []);

  const findings = useMemo(() => caseInfo?.findings ?? [], [caseInfo]);

  const grouped = useMemo(() => {
    const map = new Map<string, StoredFinding[]>();
    for (const finding of findings) {
      const list = map.get(finding.category) || [];
      list.push(finding);
      map.set(finding.category, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [findings]);

  const timeline = useMemo(
    () => [...findings].sort((a, b) => new Date(a.added_at).getTime() - new Date(b.added_at).getTime()),
    [findings]
  );
  const starred = findings.filter((finding) => finding.starred);

  function saveNotes() {
    if (!caseInfo) return;
    const updated = updateCase(caseInfo.id, { notes });
    if (updated) setCaseInfo({ ...updated });
    setNotesDirty(false);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1400);
  }

  function rename() {
    if (!caseInfo) return;
    const title = window.prompt("Case title?", caseInfo.title);
    if (title === null) return;
    const updated = updateCase(caseInfo.id, { title: title.trim() || caseInfo.title });
    if (updated) setCaseInfo({ ...updated });
  }

  function patchFinding(id: number, patch: Partial<Pick<StoredFinding, "note" | "starred" | "tags">>) {
    if (!caseInfo) return;
    const updated = updateStoredFinding(caseInfo.id, id, patch);
    if (updated) setCaseInfo({ ...updated });
  }

  function removeFinding(id: number) {
    if (!caseInfo) return;
    const updated = deleteStoredFinding(caseInfo.id, id);
    if (updated) setCaseInfo({ ...updated });
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm">Case not found in this browser.</p>
        <p className="mt-1 text-xs text-muted-foreground">Cases are stored locally and may have been deleted or created in another profile.</p>
        <Link href="/reports" className="mt-4 inline-block">
          <Button size="sm" variant="outline">back to reports</Button>
        </Link>
      </div>
    );
  }

  if (!caseInfo) {
    return <div className="mx-auto max-w-2xl px-4 py-16 text-center text-xs text-muted-foreground">reading local store…</div>;
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <Link href="/reports" className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-accent">
        <ArrowLeft className="h-3 w-3" /> reports
      </Link>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">case file #{caseInfo.id}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight sm:text-xl">{caseInfo.title}</h1>
            <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[10px]" onClick={rename}>rename</Button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
            <Badge variant="secondary" className="font-mono text-[9.5px]">{caseInfo.selector_type}</Badge>
            <span className="break-all">{caseInfo.query || "no selector"}</span>
            <span>·</span>
            <span>{findings.length} findings</span>
            <span>·</span>
            <span>{starred.length} starred</span>
            <span>·</span>
            <span>updated {new Date(caseInfo.updated_at).toISOString().slice(0, 16).replace("T", " ")}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportCase(caseInfo, "json")}>
            <Download className="h-3.5 w-3.5" /> json
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportCase(caseInfo, "csv")}>
            <Download className="h-3.5 w-3.5" /> csv
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportCase(caseInfo, "html")}>
            <FileText className="h-3.5 w-3.5" /> report
          </Button>
        </div>
      </header>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_330px]">
        <div className="min-w-0">
          <div className="mb-2 flex gap-1 border-b border-border/70 pb-2">
            {([
              ["grouped", `grouped (${findings.length})`],
              ["timeline", "timeline"],
              ["starred", `starred (${starred.length})`],
            ] as Array<[Tab, string]>).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`rounded px-2.5 py-1 text-[11px] transition-colors ${
                  tab === key ? "bg-accent-soft text-accent" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {findings.length === 0 && (
            <div className="panel px-6 py-14 text-center text-xs text-muted-foreground">This case has no findings.</div>
          )}

          {tab === "grouped" &&
            grouped.map(([category, list]) => (
              <section key={category} className="mb-3">
                <h2 className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {category} <span className="font-mono">{list.length}</span>
                </h2>
                <FindingRows findings={list} onPatch={patchFinding} onDelete={removeFinding} />
              </section>
            ))}

          {tab === "timeline" && (
            <div className="space-y-1">
              {timeline.map((finding) => (
                <div key={finding.id} className="flex flex-wrap items-start gap-2 rounded border border-border/60 px-2 py-1.5 text-[11px]">
                  <span className="mono shrink-0 text-[9px] text-muted-foreground">{finding.added_at.slice(0, 19).replace("T", " ")}</span>
                  <ConfidenceDot confidence={finding.confidence} />
                  <span className="mono text-[10px] text-muted-foreground">{finding.source}</span>
                  <span className="text-muted-foreground">{finding.label}</span>
                  <span className="mono break-all">{finding.value}</span>
                </div>
              ))}
            </div>
          )}

          {tab === "starred" && (
            <FindingRows findings={starred} onPatch={patchFinding} onDelete={removeFinding} />
          )}
        </div>

        <aside className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Analyst notes</h2>
            <div className="flex items-center gap-2">
              {saved && <span className="text-[10px] text-accent">saved</span>}
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[10px]" onClick={saveNotes} disabled={!notesDirty}>
                <Save className="h-3 w-3" /> save
              </Button>
            </div>
          </div>
          <Textarea
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
              setNotesDirty(true);
            }}
            className="min-h-[280px] font-mono text-xs"
            placeholder="Hypotheses, confidence, next steps, caveats…"
          />
          <div className="rounded border border-border/60 bg-muted/20 p-2.5 text-[10px] leading-relaxed text-muted-foreground">
            Notes and stars are stored only in this browser. Exports include notes, source URLs and fetch times.
          </div>
          <Link href="/history" className="text-[10px] text-accent hover:underline">
            open investigation history →
          </Link>
        </aside>
      </div>
    </div>
  );
}

function FindingRows({
  findings,
  onPatch,
  onDelete,
}: {
  findings: StoredFinding[];
  onPatch: (id: number, patch: Partial<Pick<StoredFinding, "note" | "starred" | "tags">>) => void;
  onDelete: (id: number) => void;
}) {
  if (findings.length === 0) {
    return <p className="rounded border border-border/60 bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">none</p>;
  }
  return (
    <div className="space-y-1.5">
      {findings.map((finding) => (
        <div key={finding.id} className={`panel px-2.5 py-2 ${finding.starred ? "border-accent/40" : ""}`}>
          <div className="flex items-start gap-2">
            <ConfidenceDot confidence={finding.confidence} className="mt-1.5" />
            <button
              onClick={() => onPatch(finding.id, { starred: !finding.starred })}
              className={finding.starred ? "mt-1 text-accent" : "mt-1 text-muted-foreground hover:text-foreground"}
              aria-label={finding.starred ? "unstar finding" : "star finding"}
            >
              <Star className="h-3.5 w-3.5" fill={finding.starred ? "currentColor" : "none"} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">{finding.label}</span>
                <Badge variant="secondary" className="font-mono text-[8.5px]">{finding.source}</Badge>
              </div>
              <div className="mono flex items-start gap-1 break-all text-[11.5px]">
                <span>{finding.value}</span>
                <CopyButton value={finding.value} className="h-5 w-5" />
              </div>
              {finding.url && (
                <a href={finding.url} target="_blank" rel="noopener noreferrer" className="break-all text-[9.5px] text-accent/90 hover:underline">
                  {finding.url}
                </a>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {(finding.tags || []).map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-[9px]">#{tag}</Badge>
                ))}
                <AddTag onAdd={(tag) => onPatch(finding.id, { tags: [...(finding.tags || []), tag] })} />
              </div>
              <input
                defaultValue={finding.note}
                placeholder="finding note…"
                onBlur={(event) => {
                  if (event.target.value !== finding.note) onPatch(finding.id, { note: event.target.value });
                }}
                className="mt-1 w-full rounded border border-input bg-background px-1.5 py-1 text-[10.5px]"
                aria-label="Finding note"
              />
              <p className="mt-0.5 font-mono text-[9px] text-muted-foreground/60">fetched {finding.fetched_at}</p>
            </div>
            <button
              onClick={() => onDelete(finding.id)}
              className="mt-1 text-muted-foreground hover:text-destructive"
              aria-label="delete finding"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function AddTag({ onAdd }: { onAdd: (tag: string) => void }) {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[9px] text-muted-foreground hover:text-accent">
        <Tag className="h-2.5 w-2.5" /> tag
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && value.trim()) {
            onAdd(value.trim());
            setValue("");
            setOpen(false);
          }
          if (event.key === "Escape") setOpen(false);
        }}
        autoFocus
        placeholder="tag"
        className="h-5 w-20 text-[10px]"
        aria-label="Add tag"
      />
      <button onClick={() => setOpen(false)} aria-label="cancel tag" className="text-muted-foreground hover:text-foreground">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
