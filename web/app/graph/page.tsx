"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { GitBranch, Network } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GraphView } from "@/components/graph-view";
import { loadInvestigations } from "@/lib/store";
import type { Investigation } from "@/lib/types";

export default function GraphPage() {
  const [items, setItems] = useState<Investigation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const list = loadInvestigations();
    setItems(list);
    setSelectedId(list[0]?.id ?? null);
    setMounted(true);
  }, []);

  const selected = useMemo(() => items.find((item) => item.id === selectedId) || null, [items, selectedId]);

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="eyebrow flex items-center gap-2">
          <GitBranch className="h-3 w-3 text-accent" /> intelligence graph
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Relationships you can defend.</h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
              The graph is built only from findings that were actually collected. Every edge keeps the source that
              produced it. No inferred family, employer or ownership links are invented.
            </p>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {mounted ? `${items.length} local investigations` : "reading local store…"}
          </span>
        </div>
      </header>

      {mounted && items.length === 0 ? (
        <div className="panel flex flex-col items-center gap-2 px-6 py-16 text-center">
          <Network className="h-5 w-5 text-muted-foreground" />
          <p className="text-sm">The graph is empty.</p>
          <p className="max-w-md text-xs text-muted-foreground">
            Run a domain or IP investigation first. DNS, RDAP, geo, passive DNS and archive findings become nodes automatically.
          </p>
          <Link href="/search">
            <Button size="sm" className="mt-1">new investigation</Button>
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[280px_1fr]">
          <aside className="panel h-fit max-h-[70vh] overflow-y-auto p-2">
            <p className="label px-1 py-1">investigations</p>
            <div className="space-y-1">
              {items.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full rounded border px-2 py-1.5 text-left transition-colors ${
                    item.id === selectedId ? "border-accent/35 bg-accent-soft/30" : "border-transparent hover:bg-muted/30"
                  }`}
                >
                  <p className="mono truncate text-[10.5px] text-foreground/90">{item.query}</p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <Badge variant="secondary" className="font-mono text-[8.5px]">{item.type}</Badge>
                    <span className="font-mono text-[9px] text-muted-foreground">{item.findings.length} findings</span>
                  </div>
                </button>
              ))}
            </div>
          </aside>
          <div className="min-w-0">
            {selected ? <GraphView investigation={selected} /> : (
              <div className="panel px-6 py-16 text-center text-xs text-muted-foreground">Select an investigation.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
