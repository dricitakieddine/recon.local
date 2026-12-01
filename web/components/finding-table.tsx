"use client";
import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import { Finding } from "@/lib/types";
import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function ConfidenceDot({ confidence }: { confidence: string }) {
  const verified = confidence === "verified";
  return (
    <span
      className={cn("dot", verified ? "dot-verified" : "dot-unverified")}
      title={verified ? "verified — read directly from an authoritative source" : "unverified — inferred / single-source, not corroborated"}
      aria-label={verified ? "verified" : "unverified"}
    />
  );
}

function fmtTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso || "—";
    return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, "Z");
  } catch { return iso || "—"; }
}

export interface FindingTableProps {
  findings: Finding[];
  /** optional render prop for an extra actions cell (e.g. add-to-case, star) */
  renderActions?: (f: Finding, index: number) => React.ReactNode;
  starred?: boolean;
}

export function FindingTable({ findings, renderActions }: FindingTableProps) {
  const [filter, setFilter] = useState("");
  const [cat, setCat] = useState<string | null>(null);

  const categories = useMemo(() => Array.from(new Set(findings.map((f) => f.category))).sort(), [findings]);
  const filtered = useMemo(() => {
    const q = filter.toLowerCase();
    return findings.filter((f) => {
      if (cat && f.category !== cat) return false;
      if (!q) return true;
      return (
        f.label.toLowerCase().includes(q) ||
        f.value.toLowerCase().includes(q) ||
        f.source.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [findings, filter, cat]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="filter findings…  ( / to search )"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="h-8 max-w-xs text-xs"
          aria-label="Filter findings"
        />
        {categories.length > 1 && (
          <div className="flex flex-wrap gap-1">
            <button onClick={() => setCat(null)} className={cn("rounded border px-1.5 py-0.5 text-[11px]", !cat ? "border-accent text-accent" : "border-border text-muted-foreground")}>all</button>
            {categories.map((c) => (
              <button key={c} onClick={() => setCat(c === cat ? null : c)} className={cn("rounded border px-1.5 py-0.5 text-[11px]", cat === c ? "border-accent text-accent" : "border-border text-muted-foreground")}>{c}</button>
            ))}
          </div>
        )}
        <span className="ml-auto text-[11px] text-muted-foreground">{filtered.length} / {findings.length}</span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr className="border-b border-border">
              <th className="w-4 px-2 py-1.5" aria-label="confidence"></th>
              <th className="px-2 py-1.5 font-medium">label</th>
              <th className="px-2 py-1.5 font-medium">value</th>
              <th className="px-2 py-1.5 font-medium">source</th>
              <th className="px-2 py-1.5 font-medium">category</th>
              <th className="px-2 py-1.5 font-medium">source URL / fetched</th>
              <th className="px-2 py-1.5 font-medium">raw</th>
              {renderActions && <th className="px-2 py-1.5 font-medium"></th>}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">No findings.</td></tr>
            ) : filtered.map((f, i) => (
              <tr key={`${f.source}-${f.label}-${i}`} className="group border-b border-border/60 last:border-0 hover:bg-muted/40" tabIndex={0}>
                <td className="px-2 py-1.5"><ConfidenceDot confidence={f.confidence} /></td>
                <td className="px-2 py-1.5 text-muted-foreground">{f.label}</td>
                <td className="mono px-2 py-1.5">
                  <div className="flex items-start gap-1">
                    <span className="break-all">{f.value}</span>
                    <CopyButton value={f.value} className="opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                </td>
                <td className="mono px-2 py-1.5 text-muted-foreground">{f.source}</td>
                <td className="px-2 py-1.5"><Badge variant="secondary">{f.category}</Badge></td>
                <td className="px-2 py-1.5 text-[11px] text-muted-foreground">
                  {f.url ? (
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="break-all text-accent hover:underline">{f.url}</a>
                  ) : <span>—</span>}
                  <div className="mono mt-0.5 text-[10px] text-muted-foreground/70">{fmtTime(f.fetched_at)}</div>
                </td>
                <td className="mono px-2 py-1.5 text-[10px] text-muted-foreground">{f.raw_ref || "—"}</td>
                {renderActions && <td className="px-2 py-1.5">{renderActions(f, i)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
