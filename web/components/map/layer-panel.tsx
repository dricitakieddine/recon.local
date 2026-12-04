"use client";

/**
 * Layer visibility panel for the intelligence map.
 * Controls which overlay layers are rendered and shows provider status
 * (record count, last updated, error state) for each layer.
 */

import { useState } from "react";
import { Layers, Eye, EyeOff, ChevronDown, ChevronUp, AlertCircle, RefreshCw } from "lucide-react";
import { type MapLayerDef } from "./map-style";
import { MapDataState, LayerData } from "@/lib/map-data";

export function LayerPanel({ layers, setLayerVisibility, pollState }: { layers: MapLayerDef[]; setLayerVisibility: (id: string, visible: boolean) => void; pollState: MapDataState | null }) {
  const [collapsed, setCollapsed] = useState(false);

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
      </div>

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
  const color = healthy ? (count > 0 ? "text-green-400" : "text-cyan-400") : "text-red-400";
  const dot = healthy ? "bg-green-500" : "bg-red-500";
  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-border/60 bg-card/80 backdrop-blur">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        <span className={`font-mono text-[9px] uppercase tracking-[0.08em] ${color}`}>{status.name}</span>
      </div>
      <span className="font-mono text-[9px] text-muted-foreground">{count}</span>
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

  // Derive a status chip
  let chipLabel = visible ? "LIVE" : "OFF";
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
    chipLabel = "LIVE";
    chipColor = "text-cyan-400 border-cyan-400/30 bg-cyan-400/10";
  } else {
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
        title={error ? error : lastUpdated ? `Updated ${formatRelative(lastUpdated)}` : undefined}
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
