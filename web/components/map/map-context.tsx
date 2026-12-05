"use client";

/**
 * VEYLSINT Intelligence Map Context.
 *
 * MapLibre GL JS with CartoDB Dark Matter basemap tiles (no API key, free).
 * Supports both 2D map and 3D globe modes. All layers are optional and
 * toggleable from the layer panel.
 *
 * Honest data contract: layers render empty until populated by live data
 * modules. No fabricated markers ever appear. Empty states are shown
 * explicitly — never labelled LIVE when no data was received.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { DARK_BASE_STYLE, DEFAULT_LAYERS, type MapLayerDef } from "./map-style";

const DEFAULT_CENTER: [number, number] = [2.0, 28.0]; // Algeria center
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

interface MapContextValue {
  map: maplibregl.Map | null;
  containerRef: React.RefObject<HTMLDivElement>;
  layers: MapLayerDef[];
  setLayerVisibility: (id: string, visible: boolean) => void;
  addMarkers: (layerId: string, features: MapMarker[]) => void;
  clearMarkers: (layerId: string) => void;
  flyTo: (lng: number, lat: number, zoom?: number) => void;
  isReady: boolean;
  isGlobe: boolean;
  setGlobeMode: (enabled: boolean) => void;
  selectedEntity: MapMarker | null;
  setSelectedEntity: (entity: MapMarker | null) => void;
  highlightEntity: (lng: number, lat: number, zoom?: number) => void;
}

const MapContext = createContext<MapContextValue | null>(null);

export function MapProvider({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isGlobe, setIsGlobe] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<MapMarker | null>(null);
  const [layers, setLayers] = useState<MapLayerDef[]>(DEFAULT_LAYERS);

  // Initialize the map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // Use local CSP-compliant MapLibre worker (served from /public)
    maplibregl.setWorkerUrl("/maplibre-gl-csp-worker.js");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_BASE_STYLE,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      hash: false,
      interactive: true,
      dragRotate: isGlobe,
      touchZoomRotate: isGlobe,
      attributionControl: { compact: true } as const,
    });

    mapRef.current = map;

    map.on("load", () => {
      // Add overlay sources/layers for every overlay category so they exist
      // even when empty. This prevents "source not found" errors when data
      // arrives later.
      for (const layer of layers) {
        if (layer.category !== "overlay") continue;
        const sourceId = `source-${layer.id}`;
        const layerId = `overlay-${layer.id}`;
        if (!map.getSource(sourceId)) {
          map.addSource(sourceId, {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: layerId,
            type: "circle",
            source: sourceId,
            paint: {
              "circle-radius": 5,
              "circle-color": "#4ade80",
              "circle-opacity": 0.8,
            },
            layout: { visibility: layer.visible ? "visible" : "none" },
          });
        }
      }
      setIsReady(true);
    });

    map.on("error", (e) => {
      console.error("MapLibre error:", e);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      setIsReady(false);
    };
  }, [isGlobe, layers]);

  // Toggle 3D globe mode (pitch + rotate)
  const setGlobeMode = useCallback((enabled: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    setIsGlobe(enabled);
    map.dragRotate.enable();
    map.touchZoomRotate.enable();
    if (enabled) {
      map.easeTo({ pitch: 45, bearing: 0, duration: 800 });
    } else {
      map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
    }
  }, []);

  const setLayerVisibility = useCallback((id: string, visible: boolean) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible } : l))
    );

    const map = mapRef.current;
    if (!map) return;

    const layerId = `overlay-${id}`;
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
    }
  }, []);

  const addMarkers = useCallback((
    layerId: string,
    features: MapMarker[]
  ) => {
    const map = mapRef.current;
    if (!map) return;

    const sourceId = `source-${layerId}`;
    const layerIdFull = `overlay-${layerId}`;

    // Create source/layer if they don't exist yet (late-joining overlay)
    if (!map.getSource(sourceId)) {
      map.addSource(sourceId, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: layerIdFull,
        type: "circle",
        source: sourceId,
        paint: {
          "circle-radius": 5,
          "circle-color": "#4ade80",
          "circle-opacity": 0.8,
        },
        layout: { visibility: "visible" },
      });
    }

    const source = map.getSource(sourceId) as maplibregl.GeoJSONSource;
    source.setData({
      type: "FeatureCollection",
      features: features.map((f) => ({
        type: "Feature",
        properties: {
          title: f.title,
          description: f.description,
          type: f.type,
          source: f.source,
          confidence: f.confidence,
        },
        geometry: { type: "Point", coordinates: [f.lng, f.lat] },
      })),
    });
  }, []);

  const clearMarkers = useCallback((layerId: string) => {
    const map = mapRef.current;
    if (!map) return;
    const sourceId = `source-${layerId}`;
    if (map.getSource(sourceId)) {
      (map.getSource(sourceId) as maplibregl.GeoJSONSource).setData({
        type: "FeatureCollection",
        features: [],
      });
    }
  }, []);

  const flyTo = useCallback((lng: number, lat: number, zoom?: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [lng, lat],
      zoom: zoom ?? 5,
      duration: 1500,
      easing: (t: number) => t * (2 - t),
    });
  }, []);

  const highlightEntity = useCallback((lng: number, lat: number, zoom?: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [lng, lat],
      zoom: zoom ?? 6,
      duration: 1200,
      easing: (t: number) => t * (2 - t),
    });
  }, []);

  const value = useMemo<MapContextValue>(
    () => ({
      map: mapRef.current,
      containerRef,
      layers,
      setLayerVisibility,
      addMarkers,
      clearMarkers,
      flyTo,
      isReady,
      isGlobe,
      setGlobeMode,
      selectedEntity,
      setSelectedEntity,
      highlightEntity,
    }),
    [layers, setLayerVisibility, addMarkers, clearMarkers, flyTo, highlightEntity, isReady, isGlobe, setGlobeMode, selectedEntity, setSelectedEntity]
  );

  return <MapContext.Provider value={value}>{children}</MapContext.Provider>;
}

export function useMap() {
  const ctx = useContext(MapContext);
  if (!ctx) {
    throw new Error("useMap must be used within a MapProvider");
  }
  return ctx;
}
