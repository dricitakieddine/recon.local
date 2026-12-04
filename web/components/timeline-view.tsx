"use client";

import { Activity, CheckCircle2, AlertTriangle, Square } from "lucide-react";
import type { Investigation } from "@/lib/types";
import { cn } from "@/lib/utils";

function time(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toISOString().replace("T", " ").replace(/\.\d+Z$/, "Z");
  } catch {
    return iso;
  }
}

export function TimelineView({ investigation }: { investigation: Investigation }) {
  const runs = [...investigation.sourceRuns].sort((a, b) => {
    const left = a.startedAt ? new Date(a.startedAt).getTime() : 0;
    const right = b.startedAt ? new Date(b.startedAt).getTime() : 0;
    return left - right;
  });

  return (
    <div className="space-y-3">
      <div className="panel p-4">
        <p className="eyebrow">timeline</p>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[10px] text-muted-foreground">
          <span>started {time(investigation.createdAt)}</span>
          <span>finished {time(investigation.finishedAt)}</span>
          <span>duration {investigation.durationMs ?? 0}ms</span>
          <span>mode {investigation.mode}</span>
        </div>
        <div className="mt-4 space-y-0">
          {runs.map((run, index) => (
            <div key={run.key} className="relative flex gap-3 pb-4 last:pb-0">
              {index < runs.length - 1 && <span className="absolute left-[5px] top-3 h-full w-px bg-border" />}
              <span
                className={cn(
                  "relative mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
                  run.status === "ok" ? "bg-accent" : run.status === "error" ? "bg-destructive" : run.status === "running" ? "animate-pulse bg-accent/60" : "bg-muted-foreground/50"
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] text-foreground/90">{run.name}</span>
                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">{run.status}</span>
                  <span className="font-mono text-[9px] text-muted-foreground">{run.count} findings</span>
                  {run.durationMs !== undefined && <span className="font-mono text-[9px] text-muted-foreground">{run.durationMs}ms</span>}
                  <span className="ml-auto font-mono text-[9px] text-muted-foreground/60">{time(run.startedAt)}</span>
                </div>
                {run.error && (
                  <p className="mt-1 flex items-start gap-1.5 text-[10px] text-destructive/90">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {run.error}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel p-4">
        <p className="eyebrow">evidence sequence</p>
        <div className="mt-3 max-h-[420px] space-y-1 overflow-y-auto pr-1">
          {investigation.findings.map((finding, index) => (
            <div key={`${finding.source}-${index}`} className="flex items-start gap-2 rounded border border-border/40 px-2 py-1.5">
              <span className="mt-1 font-mono text-[8.5px] text-muted-foreground/60">{String(index + 1).padStart(2, "0")}</span>
              {finding.confidence === "verified" ? <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-accent" /> : <Square className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground/50" />}
              <div className="min-w-0">
                <p className="text-[10.5px] text-muted-foreground">
                  <span className="text-foreground/85">{finding.label}</span> · {finding.source}
                </p>
                <p className="mono break-all text-[10.5px] text-foreground/90">{finding.value}</p>
              </div>
              <span className="ml-auto shrink-0 font-mono text-[8.5px] text-muted-foreground/50">{finding.fetched_at.slice(11, 19)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SourceReport({ investigation }: { investigation: Investigation }) {
  return (
    <div className="panel p-4">
      <p className="eyebrow flex items-center gap-1.5"><Activity className="h-3 w-3 text-accent" /> source report</p>
      <div className="mt-3 overflow-x-auto">
        <table className="table-veyl">
          <thead>
            <tr><th>Source</th><th>Status</th><th>Findings</th><th>Duration</th><th>Error</th></tr>
          </thead>
          <tbody>
            {investigation.sourceRuns.map((run) => (
              <tr key={run.key}>
                <td className="text-[11px]">{run.name}</td>
                <td>
                  <span className={cn("font-mono text-[10px]", run.status === "ok" ? "text-accent" : run.status === "error" ? "text-destructive" : "text-muted-foreground")}>
                    {run.status}
                  </span>
                </td>
                <td className="font-mono text-[10px]">{run.count}</td>
                <td className="font-mono text-[10px] text-muted-foreground">{run.durationMs !== undefined ? `${run.durationMs}ms` : "—"}</td>
                <td className="text-[10px] text-muted-foreground">{run.error || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
