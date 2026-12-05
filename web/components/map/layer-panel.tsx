"use client";

/**
 * Layer visibility panel for the intelligence map.
 * Controls which overlay layers are rendered and shows provider status
 * (record count, last updated, error state) for each layer.
 *
 * Honest data contract: a layer is never labelled LIVE when it has zero
 * records. States: OFF, EMPTY, OK (N records), ERR, DOWN.
 */

import { useState } from "react";
import { Layers, Eye, EyeOff, ChevronDown, ChevronUp, AlertCircle, RefreshCw, Bug, TriangleAlert } from "lucide-react";
import { type MapLayerDef } from "./map-style";
import { MapDataState, LayerData } from "@/lib/map-data";
import { getBackendBase } from "@/lib/backend";
import { Button } from "@/components/ui/button";

export function LayerPanel({ layers, setLayerVisibility, pollState }: { layers: MapLayerDef[]; setLayerVisibility: (id: string, visible: boolean) => void; pollState: MapDataState | null }) {
  const [collapsed, setCollapsed] = useState(false);
  const [diagnostic, setDiagnostic] = useState<{ running: boolean; result: any | null; error: string | null }>({ running: false, result: null, error: null });

  const overlays = layers.filter((l) => l.category === "overlay");

  const colorMap: Record<string, string> = {
    aviation: "text-green-400",
    maritime: "text-blue-400",
    satellites: "text-purple-400",
    cameras: "text-amber-400",
    weather: "text-cyan-400",
    incidents: "text-red-400",
    boundaries: "text-muted-foreground",
  };

  const layerData = pollState?.layers ?? {};

  const backendBase = getBackendBase();

  async function runDiagnostic() {
    if (!backendBase) return;
    setDiagnostic({ running: true, result: null, error: null });
    try {
      const res = await fetch(`${backendBase.replace(/\/+$/, "")}/api/map/diagnostic`, {
        signal: AbortSignal.timeout(30_000),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        setDiagnostic({ running: false, result: null, error: `HTTP ${res.status}` });
        return;
      }
      const data = await res.json();
      setDiagnostic({ running: false, result: data, error: null });
    } catch (e) {
      setDiagnostic({ running: false, result: null, error: e instanceof Error ? e.message : "diagnostic failed" });
    }
  }

  return (
    <div className="fixed top-24 left-4 z-50 w-72 flex flex-col gap-2">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex h-8 w-8 items-center justify-center rounded border border-border/60 bg-card/80 backdrop-blur text-muted-foreground hover:text-foreground hover:border-accent/40 transition-colors"
          aria-label={collapsed ? "Expand layers" : "Collapse layers"}
        >
          {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
        <div className="flex items-center gap-1 px-2 py-1 rounded border border-border/60 bg-card/80 backdrop-blur text-xs font-mono text-muted-foreground">
          <Layers className="h-4 w-4 text-accent" />
          <span className="pl-1">Map Layers</span>
        </div>
        {backendBase && (
          <Button size="icon" variant="ghost" onClick={runDiagnostic} disabled={diagnostic.running} aria-label="Run map diagnostic">
            {diagnostic.running ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Bug className="h-3.5 w-3.5" />
            )}
          </Button>
        )}
      </div>

      {/* Diagnostic result */}
      {diagnostic.result && (
        <div className="mt-2 p-2 rounded border border-border/60 bg-card/80 backdrop-blur">
          <div className="flex items-center gap-2 mb-1">
            <TriangleAlert className="h-3 w-3 text-accent" />
            <span className="font-mono text-[9px] text-accent font-semibold">Map Diagnostic</span>
            <span className={`ml-auto font-mono text-[8px] ${diagnostic.result.ok ? "text-green-400" : "text-red-400"}`}>
              {diagnostic.result.ok ? "ALL OK" : "ISSUES FOUND"}
            </span>
          </div>
          <div className="space-y-1 text-[8.5px]">
            <div className="flex justify-between">
              <span className="text-muted-foreground/60">Basemap:</span>
              <span className={`font-mono ${diagnostic.result.basemap.ok ? "text-green-400" : "text-red-400"}`}>
                {diagnostic.result.basemap.ok ? "OK" : diagnostic.result.basemap.error || "FAILED"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground/60">Layers:</span>
              <span className="font-mono text-muted-foreground">{diagnostic.result.summary?.healthy_layers ?? 0}/{diagnostic.result.summary?.total_layers ?? 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground/60">Features:</span>
              <span className="font-mono text-accent">{diagnostic.result.summary?.total_features ?? 0}</span>
            </div>
            {Object.entries(diagnostic.result.layers || {}).map(([key, layer]: [string, any]) => (
              <div key={key} className="flex justify-between gap-2">
                <span className="font-mono text-[8px] text-muted-foreground/60 truncate" title={key}>{key}</span>
                <span className={`font-mono text-[8px] ${layer.healthy ? (layer.empty ? "text-cyan-400" : "text-green-400") : "text-red-400"}`}>
                  {layer.empty ? "EMPTY" : layer.record_count}
                </span>
              </div>
            ))}
            {diagnostic.result.error && (
              <div className="font-mono text-[8px] text-red-400 mt-1">{diagnostic.result.error}</div>
            )}
          </div>
        </div>
      )}
      {diagnostic.error && (
        <div className="mt-2 p-2 rounded border border-destructive/30 bg-destructive/10">
          <span className="font-mono text-[8px] text-destructive">Diagnostic error: {diagnostic.error}</span>
        </div>
      )}

      {/* List */}
      {!collapsed && (
        <div className="mt-2 space-y-1.5 max-h-[60vh] overflow-y-auto pr-1">
          {overlays.map((layer) => (
            <LayerRow key={layer.id} layer={layer} setLayerVisibility={setLayerVisibility} colorMap={colorMap} data={layerData[layer.id]} />
          ))}
          {pollState && (
            <div className="mt-3 pt-2 border-t border-border/60">
              <div className="flex items-center gap-2 mb-2 font-mono text-[10px] text-muted-foreground/60">
                <RefreshCw className="h-3 w-3" />
                <span>Backend status</span>
              </div>
              <div className="space-y-1">
                {Object.entries(pollState.combined?.providers || {}).map(([key, status]) => (
                  <ProviderRow key={key} status={status} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ProviderRow({ status }: { status: any }) {
  const healthy = status.healthy ?? false;
  const count = status.record_count ?? 0;
  const error = status.last_error;
  const color = error ? "text-red-400" : healthy ? (count > 0 ? "text-green-400" : "text-cyan-400") : "text-muted-foreground";
  const dot = error ? "bg-red-500" : healthy ? (count > 0 ? "bg-green-500" : "bg-cyan-500") : "bg-muted-foreground";
  const label = error ? "ERR" : healthy ? (count > 0 ? `${count}` : "EMPTY") : "DOWN";
  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-border/60 bg-card/80 backdrop-blur">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        <span className={`font-mono text-[9px] uppercase tracking-[0.08em] ${color}`}>{status.name}</span>
      </div>
      <span className={`font-mono text-[9px] ${color}`}>{label}</span>
    </div>
  );
}

function LayerRow({
  layer,
  setLayerVisibility,
  colorMap,
  data,
}: {
  layer: MapLayerDef;
  setLayerVisibility: (id: string, visible: boolean) => void;
  colorMap: Record<string, string>;
  data?: LayerData | null;
}) {
  const visible = layer.visible;
  const count = data?.markers.length ?? 0;
  const healthy = data?.status?.healthy ?? null;
  const error = data?.error;
  const lastUpdated = data?.lastUpdated;

  // Derive an honest status chip — never "LIVE" with zero records.
  let chipLabel: string;
  let chipColor: string;
  if (error) {
    chipLabel = "ERR";
    chipColor = "text-red-400 border-red-400/30 bg-red-400/10";
  } else if (healthy === false) {
    chipLabel = "DOWN";
    chipColor = "text-red-400 border-red-400/30 bg-red-400/10";
  } else if (visible && count > 0) {
    chipLabel = `${count}`;
    chipColor = "text-green-400 border-green-400/30 bg-green-400/10";
  } else if (visible) {
    chipLabel = "EMPTY";
    chipColor = "text-cyan-400 border-cyan-400/30 bg-cyan-400/10";
  } else {
    chipLabel = "OFF";
    chipColor = "text-muted-foreground border-border/60 bg-card/80";
  }

  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-transparent hover:border-border/50 hover:bg-muted/50 transition-colors group">
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={() => setLayerVisibility(layer.id, !visible)}
          aria-pressed={visible}
          aria-label={visible ? `Hide ${layer.label}` : `Show ${layer.label}`}
          className="flex h-6 w-6 items-center justify-center rounded border border-transparent p-0.5 text-accent/60 hover:text-accent hover:bg-accent/10 transition-colors"
        >
          {visible ? (
            <Eye className="h-4 w-4" />
          ) : (
            <EyeOff className="h-4 w-4 opacity-50" />
          )}
        </button>
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1">
            <span className={`font-mono text-[10px] uppercase tracking-[0.14em] ${colorMap[layer.id] || "text-muted-foreground"}`}>
              {layer.label}
            </span>
            {error && <AlertCircle className="h-3 w-3 text-red-400" aria-label={error} />}
          </div>
          <p className="font-mono text-[9px] text-muted-foreground/60 leading-none">{layer.description}</p>
        </div>
      </div>
      <span
        className={`flex h-5 items-center justify-center w-5 rounded-full border text-[9px] font-mono font-medium ${chipColor}`}
        title={error ? error : lastUpdated ? `Updated ${formatRelative(lastUpdated)}` : chipLabel === "EMPTY" ? "No data received yet" : undefined}
      >
        {chipLabel}
      </span>
    </div>
  );
}

function formatRelative(ts: number): string {
  const now = Date.now();
  const sec = Math.floor((now - ts) / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  return `${h}h ago`;
}
