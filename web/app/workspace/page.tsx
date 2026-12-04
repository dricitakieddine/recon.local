"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  Download,
  FileText,
  FolderPlus,
  GitBranch,
  LayoutGrid,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FindingsPanel } from "@/components/findings-panel";
import { GraphView } from "@/components/graph-view";
import { TimelineView, SourceReport } from "@/components/timeline-view";
import { exportInvestigation } from "@/lib/export";
import { createCaseFromInvestigation, getInvestigation } from "@/lib/store";
import type { Investigation } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "findings" | "graph" | "timeline" | "sources";

const TABS: Array<{ key: Tab; label: string; icon: typeof LayoutGrid }> = [
  { key: "findings", label: "Findings", icon: LayoutGrid },
  { key: "graph", label: "Graph", icon: GitBranch },
  { key: "timeline", label: "Timeline", icon: Clock },
  { key: "sources", label: "Source report", icon: Terminal },
];

export default function WorkspacePage() {
  const [investigation, setInvestigation] = useState<Investigation | null>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>("findings");
  const [caseNotice, setCaseNotice] = useState<string | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) {
      setMissing(true);
      return;
    }
    const found = getInvestigation(id);
    if (found) setInvestigation(found);
    else setMissing(true);
  }, []);

  const verified = useMemo(
    () => investigation?.findings.filter((finding) => finding.confidence === "verified").length ?? 0,
    [investigation]
  );

  if (missing) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm">This investigation is not in the local store.</p>
        <p className="mt-1 text-xs text-muted-foreground">
          History lives in this browser only. It may have been deleted or created in another browser profile.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/history">
            <Button variant="outline" size="sm">history</Button>
          </Link>
          <Link href="/search">
            <Button size="sm">new investigation</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!investigation) {
    return <div className="mx-auto max-w-2xl px-4 py-16 text-center text-xs text-muted-foreground">reading local store…</div>;
  }

  function toCase() {
    if (!investigation) return;
    const created = createCaseFromInvestigation(investigation);
    setCaseNotice(`Case #${created.id} created with ${created.findings?.length ?? 0} findings.`);
    window.setTimeout(() => {
      window.location.href = `/case?id=${created.id}`;
    }, 500);
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <Link href="/history" className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-accent">
        <ArrowLeft className="h-3 w-3" /> history
      </Link>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <Terminal className="h-3 w-3 text-accent" /> investigation
          </p>
          <h1 className="mono mt-1 break-all text-lg font-semibold tracking-tight sm:text-xl">{investigation.query}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
            <Badge variant="secondary" className="font-mono text-[9.5px]">{investigation.type}</Badge>
            <span>{investigation.findings.length} findings</span>
            <span>·</span>
            <span>{verified} verified</span>
            <span>·</span>
            <span>{investigation.sources.length} sources</span>
            <span>·</span>
            <span>{investigation.durationMs !== undefined ? `${(investigation.durationMs / 1000).toFixed(1)}s` : "—"}</span>
            <span>·</span>
            <span>{new Date(investigation.createdAt).toISOString().slice(0, 16).replace("T", " ")}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={toCase}>
            <FolderPlus className="h-3.5 w-3.5" /> save to case
          </Button>
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => exportInvestigation(investigation, "json")}>
            <Download className="h-3.5 w-3.5" /> json
          </Button>
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => exportInvestigation(investigation, "csv")}>
            <Download className="h-3.5 w-3.5" /> csv
          </Button>
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => exportInvestigation(investigation, "html")}>
            <FileText className="h-3.5 w-3.5" /> report
          </Button>
        </div>
      </header>

      {caseNotice && (
        <p className="mt-3 rounded border border-accent/25 bg-accent-soft/40 px-3 py-2 text-xs text-accent">{caseNotice}</p>
      )}

      <div className="mt-4 flex flex-wrap gap-1 border-b border-border/70 pb-2" role="tablist" aria-label="Investigation views">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] transition-colors",
                tab === item.key ? "bg-accent-soft text-accent" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        {tab === "findings" && <FindingsPanel findings={investigation.findings} />}
        {tab === "graph" && <GraphView investigation={investigation} />}
        {tab === "timeline" && <TimelineView investigation={investigation} />}
        {tab === "sources" && (
          <div className="grid gap-3 lg:grid-cols-2">
            <SourceReport investigation={investigation} />
            <section className="panel p-4">
              <p className="eyebrow">method</p>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                This run queried {investigation.sources.length} keyless browser sources. A green confidence marker means the
                value was read directly from the named authoritative source. Grey means third-party enrichment, a search
                match, inference or a manual verification link.
              </p>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                Absence of a finding is not proof of absence. Public sources can be stale, rate-limited or wrong. Verify
                important conclusions independently before acting on them.
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
