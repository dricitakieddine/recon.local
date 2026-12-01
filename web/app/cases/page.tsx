"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import { CaseInfo } from "@/lib/types";

export default function CasesPage() {
  const [cases, setCases] = useState<CaseInfo[]>([]);
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const r = await apiGet<{ cases: CaseInfo[] }>(`/api/cases?archived=${showArchived}`);
      setCases(r.cases);
    } catch { setCases([]); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [showArchived]);

  const filtered = cases.filter((c) =>
    !search || c.title.toLowerCase().includes(search.toLowerCase()) || c.query.toLowerCase().includes(search.toLowerCase()));

  async function create() {
    const title = window.prompt("Case title?", "New case");
    if (title === null) return;
    await apiPost("/api/cases", { title, query: "", selector_type: "username" });
    load();
  }
  async function del(id: number) { if (confirm("Delete this case and its findings?")) { await apiDelete(`/api/cases/${id}`); load(); } }
  async function toggleArchive(c: CaseInfo) { await apiPatch(`/api/cases/${c.id}`, { archived: !c.archived }); load(); }

  return (
    <div className="mx-auto max-w-[1100px] px-3 py-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="text-sm font-semibold">Cases</h1>
        <div className="relative">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="search cases…" className="h-8 w-56 pl-7 text-xs" />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> archived
        </label>
        <Button size="sm" onClick={create} className="ml-auto gap-1.5"><Plus className="h-3.5 w-3.5" />new case</Button>
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">title</th>
              <th className="px-3 py-2 font-medium">query</th>
              <th className="px-3 py-2 font-medium">type</th>
              <th className="px-3 py-2 font-medium">findings</th>
              <th className="px-3 py-2 font-medium">updated</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">No cases. Run a search and “add to case”.</td></tr>
            ) : filtered.map((c) => (
              <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                <td className="mono px-3 py-2 text-muted-foreground">#{c.id}</td>
                <td className="px-3 py-2"><Link href={`/case/${c.id}`} className="font-medium text-accent hover:underline">{c.title}</Link>{c.archived && <Badge variant="secondary" className="ml-1">archived</Badge>}</td>
                <td className="mono px-3 py-2 text-muted-foreground">{c.query || "—"}</td>
                <td className="px-3 py-2"><Badge variant="secondary">{c.selector_type}</Badge></td>
                <td className="mono px-3 py-2">{c.finding_count}</td>
                <td className="mono px-3 py-2 text-[10px] text-muted-foreground">{new Date(c.updated_at).toISOString().slice(0, 16).replace("T", " ")}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" title={c.archived ? "restore" : "archive"} onClick={() => toggleArchive(c)}>{c.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" title="delete" onClick={() => del(c.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
