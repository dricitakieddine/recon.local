"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Download,
  FolderSearch,
  Search,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfidenceDot } from "@/components/findings-panel";
import { deleteInvestigation, loadInvestigations } from "@/lib/store";
import { exportInvestigation } from "@/lib/export";
import type { Investigation } from "@/lib/types";
import { cn } from "@/lib/utils";

function stamp(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toISOString().slice(0, 16).replace("T", " ");
  } catch {
    return iso;
  }
}

export default function HistoryPage() {
  const [items, setItems] = useState<Investigation[]>([]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setItems(loadInvestigations());
    setMounted(true);
  }, []);

  const types = useMemo(() => [...new Set(items.map((item) => item.type))].sort(), [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (type && item.type !== type) return false;
      if (!needle) return true;
      return `${item.query} ${item.type} ${item.findings.map((finding) => finding.value).join(" ")}`
        .toLowerCase()
        .includes(needle);
    });
  }, [items, query, type]);

  function remove(id: string) {
    if (!window.confirm("Delete this investigation from this browser? Cases are not affected.")) return;
    setItems(deleteInvestigation(id));
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="eyebrow flex items-center gap-2">
          <FolderSearch className="h-3 w-3 text-accent" /> investigation history
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Everything you have looked at.</h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
              Investigations are stored only in this browser. Delete one here and it is gone; create a case first if you
              need to keep curated evidence.
            </p>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {mounted ? `${items.length} local runs` : "reading local store…"}
          </span>
        </div>
      </header>

      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by selector, finding or type…"
            aria-label="Filter investigations"
            className="h-8 w-64 pl-8 text-xs"
          />
        </div>
        <button onClick={() => setType(null)} className="chip" data-on={type === null}>
          all
        </button>
        {types.map((item) => (
          <button key={item} onClick={() => setType(item === type ? null : item)} className="chip" data-on={type === item}>
            {item}
          </button>
        ))}
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{filtered.length} shown</span>
      </div>

      <div className="panel mt-3 overflow-hidden">
        {mounted && filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
            <p className="text-sm">No investigations here yet.</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Run a keyless search and it will appear in this local history automatically.
            </p>
            <Link href="/search">
              <Button size="sm" className="mt-1 gap-1.5">
                open workspace <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-veyl">
              <thead>
                <tr>
                  <th className="w-5" aria-label="status" />
                  <th>Selector</th>
                  <th>Type</th>
                  <th className="hidden sm:table-cell">Findings</th>
                  <th className="hidden md:table-cell">Sources</th>
                  <th className="hidden lg:table-cell">Duration</th>
                  <th className="hidden lg:table-cell">When</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className="group">
                    <td className="pt-3">
                      <ConfidenceDot confidence={item.status === "complete" ? "verified" : "unverified"} />
                    </td>
                    <td>
                      <Link href={`/workspace?id=${encodeURIComponent(item.id)}`} className="mono break-all text-[11.5px] text-foreground/90 hover:text-accent">
                        {item.query}
                      </Link>
                      <p className="mt-0.5 font-mono text-[9px] text-muted-foreground/60">{item.id}</p>
                    </td>
                    <td>
                      <Badge variant="secondary" className="font-mono text-[9.5px]">{item.type}</Badge>
                    </td>
                    <td className="hidden font-mono text-[10.5px] sm:table-cell">{item.findings.length}</td>
                    <td className="hidden font-mono text-[10px] text-muted-foreground md:table-cell">{item.sources.length}</td>
                    <td className="hidden font-mono text-[10px] text-muted-foreground lg:table-cell">
                      {item.durationMs !== undefined ? `${(item.durationMs / 1000).toFixed(1)}s` : "—"}
                    </td>
                    <td className="hidden font-mono text-[10px] text-muted-foreground lg:table-cell">{stamp(item.createdAt)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-0.5">
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Open investigation" asChild>
                          <Link href={`/workspace?id=${encodeURIComponent(item.id)}`}>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Export JSON" onClick={() => exportInvestigation(item, "json")}>
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className={cn("h-7 w-7 text-muted-foreground hover:text-destructive")} title="Delete" onClick={() => remove(item.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
