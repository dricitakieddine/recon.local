"use client";

import { useMemo, useRef, useState } from "react";
import { Download, GitBranch, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/export";
import type { Finding, Investigation } from "@/lib/types";

interface GraphNode {
  id: string;
  label: string;
  category: string;
  confidence: "verified" | "unverified";
  url: string | null;
  source: string;
}

interface GraphEdge {
  from: string;
  to: string;
  label: string;
  source: string;
}

const GRAPH_CATEGORIES = new Set([
  "dns",
  "network",
  "geo",
  "asn",
  "rdap",
  "passive-dns",
  "repository",
  "profile",
  "public-data",
  "archive",
  "threat",
  "url",
  "port",
  "tech",
  "vuln",
  "mail",
  "breach",
]);

const COLORS: Record<string, string> = {
  selector: "#86efac",
  dns: "#4ade80",
  network: "#38bdf8",
  geo: "#a78bfa",
  asn: "#fbbf24",
  rdap: "#f472b6",
  "passive-dns": "#34d399",
  repository: "#c084fc",
  profile: "#fb923c",
  "public-data": "#60a5fa",
  archive: "#facc15",
  threat: "#f87171",
  url: "#22d3ee",
  port: "#94a3b8",
  tech: "#a3e635",
  vuln: "#ef4444",
  mail: "#f59e0b",
  breach: "#fb7185",
};

function short(value: string, max = 32): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function buildGraph(investigation: Investigation): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [
    {
      id: "root",
      label: short(investigation.query, 38),
      category: "selector",
      confidence: "verified",
      url: null,
      source: "VEYLSINT selector",
    },
  ];
  const edges: GraphEdge[] = [];
  const seen = new Set<string>(["root"]);
  let budget = 52;

  function add(node: GraphNode, edge: GraphEdge) {
    if (budget <= 0) return;
    if (!seen.has(node.id)) {
      seen.add(node.id);
      nodes.push(node);
      budget -= 1;
    }
    if (!edges.some((item) => item.from === edge.from && item.to === edge.to && item.label === edge.label)) {
      edges.push(edge);
    }
  }

  for (const finding of investigation.findings as Finding[]) {
    if (budget <= 0) break;
    if (!GRAPH_CATEGORIES.has(finding.category)) continue;
    if (!finding.value || finding.value === "—") continue;

    if (finding.category === "passive-dns" && finding.value.includes("→")) {
      const [left, right] = finding.value.split("→").map((part) => part.trim());
      if (left && right) {
        const leftId = `passive:${left}`;
        const rightId = `passive:${right}`;
        add(
          { id: leftId, label: short(left), category: "dns", confidence: "unverified", url: finding.url, source: finding.source },
          { from: "root", to: leftId, label: "observed hostname", source: finding.source }
        );
        add(
          { id: rightId, label: short(right), category: "network", confidence: finding.confidence, url: finding.url, source: finding.source },
          { from: leftId, to: rightId, label: "resolved to", source: finding.source }
        );
        continue;
      }
    }

    const id = `${finding.category}:${finding.value}`;
    add(
      {
        id,
        label: short(finding.label === "candidate" ? finding.value : finding.value),
        category: finding.category,
        confidence: finding.confidence,
        url: finding.url,
        source: finding.source,
      },
      {
        from: "root",
        to: id,
        label: finding.label,
        source: finding.source,
      }
    );
  }

  return { nodes, edges };
}

export function GraphView({ investigation }: { investigation: Investigation }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const { nodes, edges } = useMemo(() => buildGraph(investigation), [investigation]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const centerX = 450;
    const centerY = 320;
    map.set("root", { x: centerX, y: centerY });
    const others = nodes.filter((node) => node.id !== "root");
    const ring = Math.min(270, 150 + others.length * 2.4);
    others.forEach((node, index) => {
      const angle = (index / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2;
      const wobble = 1 + ((index % 3) - 1) * 0.08;
      map.set(node.id, {
        x: centerX + Math.cos(angle) * ring * wobble,
        y: centerY + Math.sin(angle) * ring * 0.78 * wobble,
      });
    });
    return map;
  }, [nodes]);

  function downloadSVG() {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("style", "background:#040705");
    downloadText(`veylsint-graph-${investigation.type}.svg`, new XMLSerializer().serializeToString(clone), "image/svg+xml");
  }

  if (nodes.length <= 1) {
    return (
      <div className="panel flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
        <GitBranch className="h-5 w-5 text-muted-foreground" />
        <p className="text-sm">No graph relationships yet.</p>
        <p className="max-w-md text-xs text-muted-foreground">
          The graph only draws relationships that appear as evidence in the investigation. Run a domain or IP investigation to populate it.
        </p>
      </div>
    );
  }

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2">
        <span className="label flex items-center gap-1.5">
          <GitBranch className="h-3 w-3 text-accent" /> evidence graph
        </span>
        <span className="font-mono text-[9.5px] text-muted-foreground">
          {nodes.length} nodes · {edges.length} edges · every edge is source-attributed
        </span>
        <span className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[10px]" onClick={downloadSVG}>
            <Download className="h-3 w-3" /> SVG
          </Button>
        </span>
      </div>
      <div className="overflow-x-auto bg-[#030504]">
        <svg ref={svgRef} viewBox="0 0 900 640" className="h-[520px] w-full min-w-[760px]" role="img" aria-label="Investigation evidence graph">
          <defs>
            <radialGradient id="root-glow">
              <stop offset="0%" stopColor="#4ade80" stopOpacity=".35" />
              <stop offset="100%" stopColor="#4ade80" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="450" cy="320" r="300" fill="none" stroke="#12231a" strokeWidth="1" />
          <circle cx="450" cy="320" r="210" fill="none" stroke="#0e1c15" strokeWidth="1" />
          {edges.map((edge, index) => {
            const a = positions.get(edge.from);
            const b = positions.get(edge.to);
            if (!a || !b) return null;
            const active = !focus || focus === edge.from || focus === edge.to;
            return (
              <line
                key={`${edge.from}-${edge.to}-${index}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={active ? "#2c6b47" : "#16241c"}
                strokeWidth={active ? 1.15 : 0.7}
                opacity={active ? 0.9 : 0.35}
              >
                <title>{`${edge.label} · ${edge.source}`}</title>
              </line>
            );
          })}
          {nodes.map((node) => {
            const position = positions.get(node.id);
            if (!position) return null;
            const color = COLORS[node.category] || "#8ea79a";
            const isRoot = node.id === "root";
            const active = !focus || focus === node.id;
            const radius = isRoot ? 9 : 4.5;
            return (
              <a
                key={node.id}
                href={node.url || undefined}
                target={node.url ? "_blank" : undefined}
                rel="noopener noreferrer"
                onMouseEnter={() => setFocus(node.id)}
                onMouseLeave={() => setFocus(null)}
                style={{ cursor: node.url ? "pointer" : "default" }}
              >
                <title>{`${node.label}\n${node.category} · ${node.confidence}\n${node.source}${node.url ? `\n${node.url}` : ""}`}</title>
                {isRoot && <circle cx={position.x} cy={position.y} r="58" fill="url(#root-glow)" />}
                <circle
                  cx={position.x}
                  cy={position.y}
                  r={radius}
                  fill={isRoot ? "#4ade80" : color}
                  stroke={node.confidence === "verified" ? "#d9fbe6" : "#203028"}
                  strokeWidth={isRoot ? 2 : 1}
                  opacity={active ? 1 : 0.45}
                />
                <text
                  x={position.x}
                  y={position.y + (isRoot ? 24 : 15)}
                  textAnchor="middle"
                  fill={active ? "#cfe0d5" : "#61786b"}
                  fontFamily="ui-monospace, monospace"
                  fontSize={isRoot ? 11 : 8.5}
                  opacity={active ? 1 : 0.45}
                >
                  {node.label}
                </text>
              </a>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border/60 px-3 py-2 font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> selector</span>
        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#38bdf8]" /> network</span>
        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#f472b6]" /> registration</span>
        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#fb923c]" /> profile</span>
        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[#f87171]" /> threat</span>
        <span className="ml-auto flex items-center gap-1"><Maximize2 className="h-3 w-3" /> hover to isolate · click to open source</span>
      </div>
    </div>
  );
}
