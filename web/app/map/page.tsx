"use client";

/**
 * VEYLSINT — Global Intelligence Map.
 *
 * Full-screen MapLibre GL JS dashboard with overlays for aviation, maritime,
 * satellites, public cameras, weather, and incidents. All data comes from
 * free, no-API-key public sources. No fabricated data.
 *
 * Honest data contract: overlays render empty until populated by live data
 * modules (Phase 4). Search results come from OpenStreetMap Nominatim and
 * are labelled as such.
 */

export const dynamic = "force-dynamic";

import { useEffect, useState, useCallback, useRef } from "react";
import { Search, RefreshCw, Crosshair, Maximize, Minimize, Compass, Share2 } from "lucide-react";
import { useMap } from "@/components/map/map-context";
import { MapProvider } from "@/components/map/map-context";
import { LayerPanel } from "@/components/map/layer-panel";
import { LAYER_PAINTS } from "@/components/map/map-style";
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

function MapPageInner() {
  const { map, isReady, flyTo, addMarkers, layers, setLayerVisibility } = useMap();
  const [searchQuery, setSearchQuery] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [layerData, setLayerData] = useState<Record<string, MapMarker[]>>({});
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radarRef = useRef<HTMLDivElement>(null);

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
          setLayerData((prev) => ({ ...prev, search: [{ lng: parseFloat(lon), lat: parseFloat(lat), title: value, description: display_name }] }));
        }
      })
      .catch(() => {
        clearTimeout(timer);
        setIsSearching(false);
      });
  }, [map, flyTo, addMarkers]);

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

  // Wire live data to map layers when ready.
  useEffect(() => {
    if (!map || !isReady) return;
    // Ensure each overlay source/layer exists even when empty so toggles work.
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

  // Apply live data to the matching overlay layer.
  useEffect(() => {
    if (!map) return;
    Object.entries(layerData).forEach(([layerId, features]) => {
      const sourceId = `source-${layerId}`;
      if (map.getSource(sourceId)) {
        (map.getSource(sourceId) as maplibregl.GeoJSONSource).setData({
          type: "FeatureCollection",
          features: features.map((f) => ({
            type: "Feature",
            properties: { title: f.title, description: f.description, type: f.type, source: f.source, confidence: f.confidence },
            geometry: { type: "Point", coordinates: [f.lng, f.lat] },
          })),
        });
      }
    });
  }, [map, layerData]);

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
      <LayerPanel layers={layers} setLayerVisibility={setLayerVisibility} />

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
      </div>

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