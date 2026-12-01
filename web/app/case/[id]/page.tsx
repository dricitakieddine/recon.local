"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download, Star, Tag, Trash2, Clock, LayoutGrid, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ConfidenceDot } from "@/components/finding-table";
import { CopyButton } from "@/components/copy-button";
import { apiDelete, apiGet, apiPatch } from "@/lib/api";
import { CaseInfo, StoredFinding } from "@/lib/types";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function CasePage() {
  const params = useParams();
  const id = Number(params.id);
  const [data, setData] = useState<CaseInfo | null>(null);
  const [notes, setNotes] = useState("");
  const [notesDirty, setNotesDirty] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const c = await apiGet<CaseInfo>(`/api/cases/${id}`);
      setData(c);
      setNotes(c.notes || "");
    } catch { setData(null); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [id]);

  async function saveNotes() {
    await apiPatch(`/api/cases/${id}/notes`, { notes });
    setNotesDirty(false);
  }
  async function patchFinding(fid: number, patch: Partial<StoredFinding>) {
    const updated = await apiPatch<StoredFinding>(`/api/cases/${id}/findings/${fid}`, patch);
    setData((d) => d ? { ...d, findings: d.findings?.map((f) => (f.id === fid ? updated : f)) } : d);
  }
  async function delFinding(fid: number) {
    await apiDelete(`/api/cases/${id}/findings/${fid}`);
    setData((d) => d ? { ...d, findings: d.findings?.filter((f) => f.id !== fid) } : d);
  }
  async function renameTitle() {
    const title = window.prompt("Case title?", data?.title || "");
    if (title === null) return;
    await apiPatch(`/api/cases/${id}`, { title });
    load();
  }

  const findings = data?.findings ?? [];
  const grouped = useMemo(() => {
    const g = new Map<string, StoredFinding[]>();
    for (const f of findings) { const arr = g.get(f.category) ?? []; arr.push(f); g.set(f.category, arr); }
    return Array.from(g.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [findings]);

  const timeline = useMemo(() => [...findings].sort((a, b) => new Date(a.added_at).getTime() - new Date(b.added_at).getTime()), [findings]);
  const starred = findings.filter((f) => f.starred);

  if (loading) return <div className="px-3 py-4 text-xs text-muted-foreground">loading…</div>;
  if (!data) return <div className="px-3 py-4 text-xs text-muted-foreground">case not found. <Link href="/cases" className="text-accent">back</Link></div>;

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href="/cases" className="text-xs text-muted-foreground hover:text-foreground">← cases</Link>
        <h1 className="text-sm font-semibold">{data.title}</h1>
        <Button variant="ghost" size="sm" onClick={renameTitle}>rename</Button>
        <Badge variant="secondary">{data.selector_type}</Badge>
        <span className="mono text-xs text-muted-foreground">{data.query}</span>
        <span className="text-xs text-muted-foreground">{findings.length} findings · {starred.length} starred</span>
        <div className="ml-auto flex items-center gap-1">
          <a href={`${API}/api/cases/${id}/export.json`} download><Button variant="outline" size="sm" className="gap-1.5"><Download className="h-3.5 w-3.5" />JSON</Button></a>
          <a href={`${API}/api/cases/${id}/export.csv`} download><Button variant="outline" size="sm" className="gap-1.5"><Download className="h-3.5 w-3.5" />CSV</Button></a>
          <a href={`${API}/api/cases/${id}/export.html`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm" className="gap-1.5"><Download className="h-3.5 w-3.5" />HTML / print→PDF</Button></a>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        {/* findings */}
        <div className="min-w-0">
          <Tabs defaultValue="grouped">
            <TabsList>
              <TabsTrigger value="grouped"><LayoutGrid className="mr-1 h-3 w-3" />grouped</TabsTrigger>
              <TabsTrigger value="timeline"><Clock className="mr-1 h-3 w-3" />timeline</TabsTrigger>
              <TabsTrigger value="starred"><Star className="mr-1 h-3 w-3" />starred ({starred.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="grouped" className="space-y-4">
              {grouped.length === 0 ? <p className="rounded border border-border bg-muted px-3 py-6 text-center text-xs text-muted-foreground">No findings.</p> :
                grouped.map(([cat, fs]) => (
                  <section key={cat}>
                    <h2 className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {cat} <span className="mono">{fs.length}</span>
                    </h2>
                    <FindingRows findings={fs} onPatch={patchFinding} onDelete={delFinding} tagInput={tagInput} setTagInput={setTagInput} />
                  </section>
                ))}
            </TabsContent>

            <TabsContent value="timeline" className="space-y-1">
              {timeline.map((f) => (
                <div key={f.id} className="flex gap-2 rounded border border-border px-2 py-1.5 text-xs">
                  <span className="mono w-36 shrink-0 text-[10px] text-muted-foreground">{new Date(f.added_at).toISOString().replace("T", " ").slice(0, 19)}</span>
                  <ConfidenceDot confidence={f.confidence} />
                  <span className="mono text-muted-foreground">{f.source}</span>
                  <span className="text-muted-foreground">{f.label}</span>
                  <span className="mono break-all">{f.value}</span>
                </div>
              ))}
            </TabsContent>

            <TabsContent value="starred">
              <FindingRows findings={starred} onPatch={patchFinding} onDelete={delFinding} tagInput={tagInput} setTagInput={setTagInput} />
            </TabsContent>
          </Tabs>
        </div>

        {/* notes */}
        <aside className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Analyst notes</h2>
            <Button size="sm" variant="outline" onClick={saveNotes} disabled={!notesDirty} className="gap-1.5"><Save className="h-3.5 w-3.5" />save</Button>
          </div>
          <Textarea value={notes} onChange={(e) => { setNotes(e.target.value); setNotesDirty(true); }} className="min-h-[300px] font-mono text-xs" placeholder="notes…" />
        </aside>
      </div>
    </div>
  );
}

function FindingRows({ findings, onPatch, onDelete, tagInput, setTagInput }: {
  findings: StoredFinding[];
  onPatch: (id: number, patch: Partial<StoredFinding>) => void;
  onDelete: (id: number) => void;
  tagInput: string;
  setTagInput: (s: string) => void;
}) {
  if (findings.length === 0) return <p className="rounded border border-border bg-muted px-3 py-4 text-center text-xs text-muted-foreground">none</p>;
  return (
    <div className="space-y-1.5">
      {findings.map((f) => (
        <div key={f.id} className={`rounded border px-2 py-1.5 text-xs ${f.starred ? "border-accent/50" : "border-border"}`}>
          <div className="flex items-start gap-2">
            <ConfidenceDot confidence={f.confidence} />
            <button onClick={() => onPatch(f.id, { starred: !f.starred })} className={f.starred ? "text-accent" : "text-muted-foreground hover:text-foreground"} aria-label="star" title="star">
              <Star className="h-3.5 w-3.5" fill={f.starred ? "currentColor" : "none"} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">{f.label}</span>
                <span className="mono text-[10px] text-muted-foreground/60">{f.source}</span>
              </div>
              <div className="mono flex items-start gap-1 break-all"><span>{f.value}</span><CopyButton value={f.value} className="h-5 w-5" /></div>
              {f.url && <a href={f.url} target="_blank" rel="noopener noreferrer" className="break-all text-[10px] text-accent hover:underline">{f.url}</a>}
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {f.tags.map((t) => <Badge key={t} variant="secondary">#{t}</Badge>)}
                <AddTag onAdd={(t) => onPatch(f.id, { tags: [...f.tags, t] })} />
              </div>
              <input
                defaultValue={f.note}
                placeholder="note…"
                onBlur={(e) => { if (e.target.value !== f.note) onPatch(f.id, { note: e.target.value }); }}
                className="mt-1 w-full rounded border border-input bg-background px-1.5 py-1 text-[11px]"
                aria-label="finding note"
              />
              <div className="mt-0.5 mono text-[10px] text-muted-foreground/60">fetched {f.fetched_at} · {f.raw_ref || "no raw"}</div>
            </div>
            <button onClick={() => onDelete(f.id)} className="text-muted-foreground hover:text-destructive" aria-label="delete finding"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

function AddTag({ onAdd }: { onAdd: (t: string) => void }) {
  const [v, setV] = useState("");
  return (
    <span className="inline-flex items-center gap-1">
      <Tag className="h-3 w-3 text-muted-foreground" />
      <Input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { onAdd(v.trim()); setV(""); } }}
        placeholder="tag" className="h-5 w-20 text-[10px]" />
    </span>
  );
}
