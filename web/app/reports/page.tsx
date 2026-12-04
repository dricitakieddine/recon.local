"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, FolderOpen, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { exportCase } from "@/lib/export";
import { deleteCase, loadCases } from "@/lib/store";
import type { CaseInfo } from "@/lib/types";

function stamp(iso: string): string {
  try {
    return new Date(iso).toISOString().slice(0, 16).replace("T", " ");
  } catch {
    return iso;
  }
}

export default function ReportsPage() {
  const [cases, setCases] = useState<CaseInfo[]>([]);
  const [query, setQuery] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setCases(loadCases());
    setMounted(true);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return cases;
    return cases.filter((item) =>
      `${item.title} ${item.query} ${item.selector_type} ${item.notes}`.toLowerCase().includes(needle)
    );
  }, [cases, query]);

  const totalFindings = cases.reduce((sum, item) => sum + item.finding_count, 0);

  function remove(id: number) {
    if (!window.confirm("Delete this case and its curated findings from this browser?")) return;
    setCases(deleteCase(id));
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="eyebrow flex items-center gap-2">
          <FileText className="h-3 w-3 text-accent" /> reports &amp; exports
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Turn evidence into a deliverable.</h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
              Curated cases live in this browser. Export JSON for machines, CSV for spreadsheets, or a printable HTML
              report for a client. Every export carries source attribution and a methodology footer.
            </p>
          </div>
          <div className="flex gap-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <span>{mounted ? `${cases.length} cases` : "—"}</span>
            <span>{mounted ? `${totalFindings} findings` : ""}</span>
          </div>
        </div>
      </header>

      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter cases…"
            aria-label="Filter cases"
            className="h-8 w-64 pl-8 text-xs"
          />
        </div>
        <span className="ml-auto text-[10px] text-muted-foreground">
          create a case from any investigation with <span className="font-mono text-foreground/80">save to case</span>
        </span>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {mounted && filtered.length === 0 && (
          <div className="panel col-span-full flex flex-col items-center gap-2 px-6 py-16 text-center">
            <FolderOpen className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm">No case files yet.</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Save an investigation to a case and it will appear here with JSON, CSV and printable-report exports.
            </p>
            <Link href="/history">
              <Button size="sm" className="mt-1">open history</Button>
            </Link>
          </div>
        )}

        {filtered.map((item) => (
          <article key={item.id} className="panel panel-hover flex flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">case #{item.id}</p>
                <Link href={`/case?id=${item.id}`} className="mt-1 block truncate text-[13px] font-medium text-foreground hover:text-accent">
                  {item.title}
                </Link>
              </div>
              <Badge variant="secondary" className="font-mono text-[9px]">{item.selector_type}</Badge>
            </div>
            <p className="mono mt-1 truncate text-[10.5px] text-muted-foreground">{item.query || "no selector"}</p>
            <p className="mt-2 line-clamp-2 min-h-[2.4em] text-[10.5px] leading-relaxed text-muted-foreground">
              {item.notes || "No analyst notes yet."}
            </p>
            <div className="mt-2 flex items-center gap-3 font-mono text-[9px] text-muted-foreground">
              <span>{item.finding_count} findings</span>
              <span>{item.modules_used.length} sources</span>
              <span className="ml-auto">{stamp(item.updated_at)}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border/50 pt-2">
              <Link href={`/case?id=${item.id}`}>
                <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-[10px]">
                  <FolderOpen className="h-3 w-3" /> open
                </Button>
              </Link>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px]" onClick={() => exportCase(item, "json")}>json</Button>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px]" onClick={() => exportCase(item, "csv")}>csv</Button>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px]" onClick={() => exportCase(item, "html")}>report</Button>
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto h-7 w-7 text-muted-foreground hover:text-destructive"
                title="Delete case"
                onClick={() => remove(item.id)}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
