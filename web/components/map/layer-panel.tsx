"use client";

/**
 * Layer visibility panel for the intelligence map.
 * Controls which overlay layers are rendered.
 */

import { useState } from "react";
import { Layers, Eye, EyeOff, ChevronDown, ChevronUp } from "lucide-react";
import { type MapLayerDef } from "./map-style";

export function LayerPanel({ layers, setLayerVisibility }: { layers: MapLayerDef[]; setLayerVisibility: (id: string, visible: boolean) => void }) {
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
            <LayerRow key={layer.id} layer={layer} setLayerVisibility={setLayerVisibility} colorMap={colorMap} />
          ))}
        </div>
      )}
    </div>
  );
}

function LayerRow({
  layer,
  setLayerVisibility,
  colorMap,
}: {
  layer: MapLayerDef;
  setLayerVisibility: (id: string, visible: boolean) => void;
  colorMap: Record<string, string>;
}) {
  const visible = layer.visible;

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
          </div>
          <p className="font-mono text-[9px] text-muted-foreground/60 leading-none">{layer.description}</p>
        </div>
      </div>
      <span
        className="flex h-5 items-center justify-center w-5 rounded-full border border-border/60 bg-card/80 text-[9px] font-mono font-medium"
        style={{ color: visible ? "hsl(var(--accent))" : "hsl(var(--muted-foreground))" }}
      >
        {visible ? "LIVE" : "OFF"}
      </span>
    </div>
  );
}
