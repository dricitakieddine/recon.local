"use client";
import { useState } from "react";
import { FolderPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { CaseInfo, Finding } from "@/lib/types";

export function AddToCase({ findings, query, selectorType, modulesUsed }: {
  findings: Finding[];
  query?: string;
  selectorType?: string;
  modulesUsed?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [cases, setCases] = useState<CaseInfo[]>([]);
  const [newTitle, setNewTitle] = useState(query || "");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function loadCases() {
    try { const r = await apiGet<{ cases: CaseInfo[] }>("/api/cases"); setCases(r.cases); } catch { /* ignore */ }
  }

  function body(f: Finding) {
    return { source: f.source, category: f.category, label: f.label, value: f.value, url: f.url, confidence: f.confidence, fetched_at: f.fetched_at, raw_ref: f.raw_ref };
  }

  async function addToExisting(caseId: number) {
    setBusy(true);
    try {
      await apiPost(`/api/cases/${caseId}/findings/bulk`, findings.map(body));
      setDone(`added ${findings.length} to case #${caseId}`);
    } catch { setDone("failed"); } finally { setBusy(false); }
  }

  async function createAndAdd() {
    setBusy(true);
    try {
      const c = await apiPost<CaseInfo>("/api/cases", { title: newTitle || query || "Untitled case", query: query || "", selector_type: selectorType || "username", modules_used: modulesUsed || [] });
      await apiPost(`/api/cases/${c.id}/findings/bulk`, findings.map(body));
      setDone(`created case #${c.id} + added ${findings.length}`);
    } catch { setDone("failed"); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { loadCases(); setDone(null); } }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5" disabled={findings.length === 0}>
          <FolderPlus className="h-3.5 w-3.5" /> add to case
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add {findings.length} finding{findings.length === 1 ? "" : "s"} to a case</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">new case</label>
            <div className="flex gap-2">
              <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Case title" />
              <Button onClick={createAndAdd} disabled={busy} size="sm" className="gap-1"><Plus className="h-3.5 w-3.5" />create</Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">existing cases</label>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {cases.length === 0 ? <p className="text-xs text-muted-foreground">No cases yet.</p> :
                cases.map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded border border-border px-2 py-1.5">
                    <span className="truncate text-sm"><span className="mono text-muted-foreground">#{c.id}</span> {c.title}</span>
                    <Button size="sm" variant="ghost" onClick={() => addToExisting(c.id)} disabled={busy}>add</Button>
                  </div>
                ))}
            </div>
          </div>
          {done && <p className="text-xs text-accent">{done}</p>}
        </div>
        <DialogFooter><Button variant="ghost" onClick={() => setOpen(false)}>close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
