"use client";

/**
 * VEYLSINT — Global Intelligence Map.
 *
 * Full-screen MapLibre GL JS dashboard with overlays for aviation, maritime,
 * satellites, public cameras, weather, and incidents. All data comes from
 * free, no-API-key public sources. No fabricated data.
 *
 * Honest data contract: overlays render empty until populated by live data
 * modules. Search results come from OpenStreetMap Nominatim and are labelled
 * as such. When no self-hosted FastAPI backend is configured, layers remain
 * empty — no fabricated markers ever appear.
 */

export const dynamic = "force-dynamic";

import { useEffect, useState, useCallback, useRef } from "react";
import { Search, RefreshCw, Crosshair, Maximize, Minimize, Compass, Share2, ChevronLeft, ChevronRight } from "lucide-react";
import { useMap } from "@/components/map/map-context";
import { MapProvider } from "@/components/map/map-context";
import { LayerPanel } from "@/components/map/layer-panel";
import { LAYER_PAINTS } from "@/components/map/map-style";
import { mapData, MapDataState } from "@/lib/map-data";
import { Button } from "@/components/ui/button";

const DEFAULT_CENTER: [number, number] = [2.0, 28.0]; // Algeria
const DEFAULT_ZOOM = 3;

interface MapMarker {
  lng: number;
  lat: number;
  title?: string;
  description?: string;
  type?: string;
  source?: string;
  confidence?: "verified" | "unverified";
}

const LAYER_ORDER: string[] = ["aviation", "maritime", "satellites", "cameras", "weather", "incidents"];

function formatRelative(ts: number | null): string {
  if (!ts) return "never";
  const now = Date.now();
  const sec = Math.floor((now - ts) / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  return `${h}h ago`;
}

function statusColor(healthy: boolean | null, count: number): string {
  if (healthy === false) return "text-red-400";
  if (count > 0) return "text-green-400";
  return "text-muted-foreground";
}

function EntityDetail({ entity, onClose }: { entity: MapMarker; onClose: () => void }) {
  const descLines = (entity.description || "").split("\n");
  return (
    <div className="absolute bottom-4 right-4 z-50 w-80 max-w-[45vw] flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-card/80 backdrop-blur p-3 shadow-xl">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded border border-accent/30 bg-accent/10 flex items-center justify-center">
            {entity.type === "satellite" ? (
              <svg className="h-5 w-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
            ) : entity.type === "aircraft" ? (
              <svg className="h-5 w-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 19.5C5 20.28 5.695 21 6.5 21H18.5c.806 0 1.5-.72 1.5-1.5V19.5c0-.806-.695-1.5-1.5-1.5H6.5c-.806 0-1.5.694-1.5 1.5z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 19.5v-.735c0-.61.307-1.165.794-1.527L8.126 16l2.602-2.602c.319-.319.75-.499 1.268-.499h1.06c.518 0 .949.18 1.268.499l2.602 2.602 1.732-1.732c.487-.487.794-1.042.794-1.527V4.5c0-.806-.695-1.5-1.5-1.5H6.5c-.806 0-1.5.72-1.5 1.5v12.765c0 .61-.307 1.165-.794 1.527L6.374 19l-2.602 2.602c-.487.487-.794 1.042-.794 1.527z" /></svg>
            ) : entity.type === "vessel" ? (
              <svg className="h-5 w-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 19.5L3 21l2-1.5 2 1.5 2-1.5 2 1.5 2-1.5 2 1.5 2-1.5 2 1.5 2-1.5L21 19.5V18l-2-1.5L19 16.5l-2 1.5L17 15l-2 1.5L15 13.5l-2 1.5L13 12l-2 1.5L11 10.5l-2 1.5L9 9l-2 1.5L7 7.5l-2 1.5L5 6V19.5z" /></svg>
            ) : entity.type === "camera" ? (
              <svg className="h-5 w-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 011.664.89l.812 1.218A2 2 0 007.07 9h1.858a2 2 0 001.664-.89l.812-1.218A2 2 0 0112.07 9H21a2 2 0 012 2v6a2 2 0 01-2 2H3a2 2 0 01-2-2V9z" /></svg>
            ) : entity.type === "earthquake" || entity.type === "incident" ? (
              <svg className="h-5 w-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            ) : (
              <svg className="h-5 w-5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            )}
          </div>
          <div>
            <div className="font-mono text-xs font-semibold text-foreground">{entity.title}</div>
            <div className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
              <span className={`px-1.5 rounded border ${statusColor(entity.confidence === "verified" ? true : null, 1)}`}>
                {entity.confidence === "verified" ? "VERIFIED" : "UNVERIFIED"}
              </span>
              {entity.source && <span className="text-xs">{entity.source}</span>}
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-6 w-6 rounded border border-transparent p-0 text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            aria-label="Close details"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="rounded-md border border-border/60 bg-card/80 backdrop-blur p-3 shadow-xl max-h-[60vh] overflow-y-auto">
        <div className="space-y-2 font-mono text-[10px]">
          <div className="flex justify-between">
            <span className="text-muted-foreground/60">Type</span>
            <span className="text-foreground capitalize">{entity.type || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground/60">Position</span>
            <span className="text-foreground">{entity.lat.toFixed(4)}°, {entity.lng.toFixed(4)}°</span>
          </div>
          {descLines.length > 0 && (
            <div>
              <div className="text-muted-foreground/60 mb-1">Details</div>
              <div className="text-xs text-muted-foreground whitespace-pre-wrap break-words">{descLines.join("\n")}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MapPageInner() {
  const { map, isReady, flyTo, addMarkers, clearMarkers, layers, setLayerVisibility, selectedEntity, setSelectedEntity, highlightEntity } = useMap();
  const [searchQuery, setSearchQuery] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [pollState, setPollState] = useState<MapDataState | null>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radarRef = useRef<HTMLDivElement>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Radar sweep animation: rotate CSS overlays on the map canvas.
  useEffect(() => {
    const el = radarRef.current;
    if (!el) return;
    let r = 0;
    const tick = () => {
      r = (r + 2) % 360;
      el.style.transform = `rotate(${r}deg)`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => {};
  }, []);

  // Handle search -> fly to location
  const handleSearch = useCallback((value: string) => {
    if (!map) return;
    setIsSearching(true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(value)}`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": "VEYLSINT/1.0 (https://dricitakieddine.github.io/veylsint/; OSINT research)",
        },
      }
    )
      .then((r) => r.json())
      .then((data: Array<{ lat: string; lon: string; display_name: string }>) => {
        clearTimeout(timer);
        setIsSearching(false);
        if (data && data.length > 0) {
          const { lat, lon, display_name } = data[0];
          flyTo(parseFloat(lon), parseFloat(lat), 6);
          addMarkers("search", [
            { lng: parseFloat(lon), lat: parseFloat(lat), title: value, description: display_name, source: "OpenStreetMap Nominatim", confidence: "verified" },
          ]);
          setSelectedEntity({ lng: parseFloat(lon), lat: parseFloat(lat), title: value, description: display_name, source: "OpenStreetMap Nominatim", confidence: "verified" });
        }
      })
      .catch(() => {
        clearTimeout(timer);
        setIsSearching(false);
      });
  }, [map, flyTo, addMarkers, setSelectedEntity]);

  useEffect(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!searchQuery.trim()) return;
    searchTimeoutRef.current = setTimeout(() => {
      handleSearch(searchQuery.trim());
    }, 400);
    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [searchQuery, handleSearch]);

  // Connect the shared poller to the map: push live GeoJSON into addMarkers().
  useEffect(() => {
    unsubscribeRef.current = mapData.subscribe((state) => {
      setPollState(state);
      if (!map || !isReady) return;
      for (const [layerId, layerData] of Object.entries(state.layers)) {
        const sourceId = `source-${layerId}`;
        if (map.getSource(sourceId)) {
          (map.getSource(sourceId) as maplibregl.GeoJSONSource).setData({
            type: "FeatureCollection",
            features: layerData.markers.map((f) => ({
              type: "Feature",
              properties: { title: f.title, description: f.description, type: f.type, source: f.source, confidence: f.confidence },
              geometry: { type: "Point", coordinates: [f.lng, f.lat] },
            })),
          });
        }
      }
    });

    // Start polling (no-op if no backend configured)
    mapData.start();
    return () => {
      unsubscribeRef.current?.();
      mapData.stop();
    };
  }, [map, isReady]);

  // Wire live data to map layers when ready. Ensure each overlay source/layer exists even when empty.
  useEffect(() => {
    if (!map || !isReady) return;
    layers.forEach((layer) => {
      if (layer.category !== "overlay") return;
      const sourceId = `source-${layer.id}`;
      const layerId = `overlay-${layer.id}`;
      if (!map.getSource(sourceId)) {
        map.addSource(sourceId, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: layerId,
          type: "circle",
          source: sourceId,
          paint: LAYER_PAINTS[layer.id] || { "circle-radius": 5, "circle-color": "#4ade80" },
          layout: { visibility: layer.visible ? "visible" : "none" },
        });
      }
    });
  }, [map, isReady, layers]);

  // Click-to-select entity detail: cycle through visible markers on click.
  useEffect(() => {
    if (!map) return;
    const handler = (e: maplibregl.MapMouseEvent) => {
      // Only handle clicks on overlay layers
      const features = map.queryRenderedFeatures(e.point, {
        layers: LAYER_ORDER.map((l) => `overlay-${l}`),
      });
      if (features.length > 0) {
        const f = features[0] as any;
        const p = f.properties || {};
        const coords = f.geometry?.coordinates || [0, 0];
        setSelectedEntity({
          lng: Number(coords[0]) || 0,
          lat: Number(coords[1]) || 0,
          title: p.title || p.name || undefined,
          description: p.description || undefined,
          type: p.type || undefined,
          source: p.source || undefined,
          confidence: p.confidence as "verified" | "unverified" | undefined,
        });
        highlightEntity(Number(coords[0]) || 0, Number(coords[1]) || 0, 6);
      } else {
        setSelectedEntity(null);
      }
    };
    map.on("click", handler);
    return () => {
      map.off("click", handler);
    };
  }, [map, highlightEntity, setSelectedEntity]);

  return (
    <div className="relative h-full w-full bg-[#040705] overflow-hidden">
      {/* Map container */}
      <div className="h-full w-full" id="veylsint-map" />

      {/* Radar sweep overlay */}
      <div ref={radarRef} className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
        <div className="absolute inset-0 border-2 border-accent/20 rounded-full animate-[spin_20s_linear_infinite]" />
        <div className="absolute inset-0 border-t-2 border-accent/60 rounded-full opacity-60 animate-[spin_10s_linear_infinite]" />
        <div className="absolute inset-0 bg-gradient-to-r from-accent/20 via-transparent to-transparent h-full w-full rotate-[90deg] opacity-40 animate-[spin_15s_linear_infinite] pointer-events-none" />
      </div>

      {/* Top-left: search */}
      <div className="absolute top-4 left-4 z-40 flex flex-col gap-2">
        <div className="relative w-[320px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search a location…"
            className="h-10 w-full rounded-md border border-border/60 bg-card/80 backdrop-blur pl-9 pr-3 font-mono text-[11px] text-foreground outline-none focus:border-accent/50 transition-colors"
            spellCheck={false}
            autoComplete="off"
          />
          {isSearching && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin">
              <RefreshCw className="h-4 w-4 text-accent" />
            </div>
          )}
        </div>
        <p className="font-mono text-[9px] text-muted-foreground/60">Nominatim (OSM) · no API key</p>
      </div>

      {/* Left: layer panel */}
      <LayerPanel layers={layers} setLayerVisibility={setLayerVisibility} pollState={pollState} />

      {/* Top-right: controls */}
      <div className="absolute top-4 right-4 z-40 flex flex-col gap-2">
        <div className="flex gap-1.5">
          <Button size="icon" variant="ghost" onClick={() => map?.flyTo({ center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, duration: 1000 })}>
            <Compass className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" onClick={() => map?.fitBounds([[-18, -55], [55, 80]], { padding: 40, duration: 1000 })}>
            <Maximize className="h-4 w-4" />
          </Button>
          {!fullscreen && (
            <Button size="icon" variant="ghost" onClick={() => setFullscreen(true)}>
              <Maximize className="h-4 w-4" />
            </Button>
          )}
          {fullscreen && (
            <Button size="icon" variant="ghost" onClick={() => setFullscreen(false)}>
              <Minimize className="h-4 w-4" />
            </Button>
          )}
          <Button size="icon" variant="ghost" onClick={() => map?.resetNorth({ duration: 800 })}>
            <Crosshair className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" onClick={() => window.navigator.share?.({ title: "VEYLSINT Intelligence Map" }) || alert("Copy URL to share")}>
            <Share2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Bottom-left: status bar */}
      <div className="absolute bottom-4 left-4 z-40 flex flex-col gap-1">
        <div className="flex items-center gap-2 rounded-md border border-border/60 bg-card/80 backdrop-blur px-2 py-1.5">
          <span className="font-mono text-[10px] text-muted-foreground">VEYLSINT</span>
          <span className="w-px h-3 bg-border/60" />
          <span className="font-mono text-[10px] text-accent">MapLibre GL JS</span>
          <span className="w-px h-3 bg-border/60" />
          <span className="font-mono text-[10px] text-muted-foreground">CartoDB Dark · no key</span>
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border/60 bg-card/80 backdrop-blur px-2 py-1.5">
          <span className="font-mono text-[10px] text-muted-foreground">Overlays:</span>
          {layers
            .filter((l) => l.category === "overlay" && l.visible)
            .map((l) => (
              <span key={l.id} className="font-mono text-[9px] px-1.5 rounded border border-accent/20 bg-accent/5 text-accent/90">
                {l.label}
              </span>
            ))}
        </div>
        {pollState && (
          <div className="flex items-center gap-2 rounded-md border border-border/60 bg-card/80 backdrop-blur px-2 py-1.5">
            <span className="font-mono text-[10px] text-muted-foreground">Records:</span>
            <span className="font-mono text-[10px] text-accent">{pollState.combined?.total_records ?? 0}</span>
            <span className="w-px h-3 bg-border/60" />
            <span className="font-mono text-[10px] text-muted-foreground">{pollState.backendConfigured ? "backend" : "static"}</span>
          </div>
        )}
      </div>

      {/* Entity detail panel (bottom-right) */}
      {selectedEntity && (
        <EntityDetail entity={selectedEntity} onClose={() => setSelectedEntity(null)} />
      )}

      {/* Empty state hint when no overlays visible */}
      {!layers.some((l) => l.category === "overlay" && l.visible) && (
        <div className="absolute bottom-4 right-4 z-40 rounded-md border border-border/60 bg-card/80 backdrop-blur px-3 py-2">
          <p className="font-mono text-[10px] text-muted-foreground">No overlays enabled · use layer panel to activate</p>
        </div>
      )}
    </div>
  );
}

export default function MapPage() {
  return (
    <MapProvider>
      <MapPageInner />
    </MapProvider>
  );
}
