"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Filter, Link2, ShieldCheck, ShieldQuestion } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Finding } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ConfidenceDot({ confidence, className }: { confidence: string; className?: string }) {
  const verified = confidence === "verified";
  return (
    <span
      className={cn("dot", verified ? "dot-verified" : "dot-unverified", className)}
      title={
        verified
          ? "Verified — read directly from the named authoritative source"
          : "Unverified — third-party enrichment, search match, inference or manual link"
      }
      aria-label={verified ? "verified" : "unverified"}
    />
  );
}

function fmtTime(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso || "—";
    return date.toISOString().replace("T", " ").replace(/\.\d+Z$/, "Z");
  } catch {
    return iso || "—";
  }
}

const CATEGORY_LABELS: Record<string, string> = {
  identity: "Identity",
  dns: "DNS",
  network: "Network",
  mail: "Mail",
  "email-auth": "Email authentication",
  rdap: "Registration",
  archive: "Archives",
  threat: "Threat intelligence",
  "passive-dns": "Passive DNS",
  profile: "Profiles",
  "profile-candidate": "Profile candidates",
  "manual-profile": "Manual verification",
  repository: "Repositories",
  geo: "Geolocation",
  asn: "ASN / ownership",
  security: "Security flags",
  port: "Ports",
  tech: "Technology",
  vuln: "Vulnerability observations",
  breach: "Breach",
  "public-data": "Public data",
  reputation: "Reputation",
  url: "URL",
  phone: "Phone",
  system: "Source status",
  note: "Notes",
};

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || category.replace(/-/g, " ");
}

export interface FindingsPanelProps {
  findings: Finding[];
  emptyTitle?: string;
  emptyHint?: string;
  dense?: boolean;
  className?: string;
  actions?: React.ReactNode;
}

export function FindingsPanel({
  findings,
  emptyTitle = "No findings yet.",
  emptyHint = "Run an investigation to collect attributed public evidence.",
  dense = false,
  className,
  actions,
}: FindingsPanelProps) {
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const categories = useMemo(() => {
    const map = new Map<string, Finding[]>();
    for (const finding of findings) {
      const list = map.get(finding.category) || [];
      list.push(finding);
      map.set(finding.category, list);
    }
    return [...map.entries()].sort((a, b) => categoryLabel(a[0]).localeCompare(categoryLabel(b[0])));
  }, [findings]);

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return findings.filter((finding) => {
      if (category && finding.category !== category) return false;
      if (!query) return true;
      return [finding.label, finding.value, finding.source, finding.category, finding.note || ""]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [findings, filter, category]);

  const grouped = useMemo(() => {
    const map = new Map<string, Finding[]>();
    for (const finding of filtered) {
      const list = map.get(finding.category) || [];
      list.push(finding);
      map.set(finding.category, list);
    }
    return [...map.entries()].sort((a, b) => categoryLabel(a[0]).localeCompare(categoryLabel(b[0])));
  }, [filtered]);

  const verified = filtered.filter((finding) => finding.confidence === "verified").length;

  if (findings.length === 0) {
    return (
      <div className={cn("panel flex flex-col items-center justify-center gap-2 px-6 py-14 text-center", className)}>
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-muted/40">
          <Link2 className="h-4 w-4 text-muted-foreground" />
        </span>
        <p className="text-sm text-foreground/90">{emptyTitle}</p>
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">{emptyHint}</p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter findings…"
            aria-label="Filter findings"
            className="h-8 w-56 pl-8 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button onClick={() => setCategory(null)} className="chip" data-on={category === null}>
            all
          </button>
          {categories.map(([key, list]) => (
            <button key={key} onClick={() => setCategory(key === category ? null : key)} className="chip" data-on={category === key}>
              {categoryLabel(key)} <span className="opacity-60">{list.length}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3 font-mono text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3 text-accent" /> {verified} verified
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldQuestion className="h-3 w-3" /> {filtered.length - verified} contextual
          </span>
          <span>
            {filtered.length}/{findings.length}
          </span>
          {actions}
        </div>
      </div>

      {grouped.map(([key, list]) => {
        const isCollapsed = collapsed[key];
        return (
          <section key={key} className="panel overflow-hidden">
            <button
              onClick={() => setCollapsed((state) => ({ ...state, [key]: !state[key] }))}
              className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left transition-colors hover:bg-muted/20"
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/80">{categoryLabel(key)}</span>
              <span className="font-mono text-[10px] text-muted-foreground">{list.length}</span>
              <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/60">
                {list.filter((finding) => finding.confidence === "verified").length} verified
              </span>
            </button>
            {!isCollapsed && (
              <div className="overflow-x-auto">
                <table className="table-veyl">
                  <thead>
                    <tr>
                      <th className="w-5" aria-label="Confidence" />
                      <th>Label</th>
                      <th>Value</th>
                      <th>Source</th>
                      <th className="hidden lg:table-cell">Source URL</th>
                      <th className="hidden xl:table-cell">Fetched</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((finding, index) => (
                      <tr key={`${finding.source}-${finding.label}-${finding.value}-${index}`}>
                        <td className="pt-3">
                          <ConfidenceDot confidence={finding.confidence} />
                        </td>
                        <td className="whitespace-nowrap text-[11px] text-muted-foreground">{finding.label}</td>
                        <td className="max-w-[440px]">
                          <div className="flex items-start gap-1">
                            <span className={cn("mono break-all text-[11.5px] text-foreground/95", dense && "text-[11px]")}>{finding.value}</span>
                            <CopyButton value={finding.value} className="h-5 w-5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                          </div>
                          {finding.note && <p className="mt-0.5 max-w-[520px] text-[10px] leading-relaxed text-muted-foreground/75">{finding.note}</p>}
                        </td>
                        <td className="whitespace-nowrap">
                          <Badge variant={finding.confidence === "verified" ? "verified" : "unverified"} className="font-mono text-[9.5px]">
                            {finding.source}
                          </Badge>
                        </td>
                        <td className="hidden max-w-[230px] lg:table-cell">
                          {finding.url ? (
                            <a href={finding.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 break-all text-[10.5px] text-accent/90 hover:underline">
                              <span className="line-clamp-2">{finding.url}</span>
                              <ExternalLink className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-muted-foreground/50">—</span>
                          )}
                        </td>
                        <td className="hidden whitespace-nowrap font-mono text-[9.5px] text-muted-foreground/70 xl:table-cell">{fmtTime(finding.fetched_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {filtered.length === 0 && (
        <div className="panel px-4 py-8 text-center text-xs text-muted-foreground">
          No findings match this filter.
          <Button variant="ghost" size="sm" className="ml-2" onClick={() => { setFilter(""); setCategory(null); }}>
            clear
          </Button>
        </div>
      )}
    </div>
  );
}
