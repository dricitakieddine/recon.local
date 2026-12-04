"use client";

/**
 * VEYLSINT Intelligence Map Context — simplified, no-CSP mode.
 *
 * MapLibre GL JS with OpenStreetMap tiles (no API key, free).
 * All layers are optional and toggleable from the layer panel.
 *
 * Honest data contract: layers render empty until populated by live data
 * modules (Phase 4). No fabricated markers ever appear.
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
  layers: any[];
  setLayerVisibility: (id: string, visible: boolean) => void;
  addMarkers: (layerId: string, features: MapMarker[]) => void;
  clearMarkers: (layerId: string) => void;
  flyTo: (lng: number, lat: number, zoom?: number) => void;
  isReady: boolean;
  selectedEntity: MapMarker | null;
  setSelectedEntity: (entity: MapMarker | null) => void;
  highlightEntity: (lng: number, lat: number, zoom?: number) => void;
}

const MapContext = createContext<MapContextValue | null>(null);

export function MapProvider({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<MapMarker | null>(null);
  const [layers, setLayers] = useState([
    { id: "boundaries", label: "Boundaries", category: "overlay", visible: true },
    { id: "aviation", label: "Aircraft", category: "overlay", visible: false },
    { id: "maritime", label: "Vessels", category: "overlay", visible: false },
    { id: "satellites", label: "Satellites", category: "overlay", visible: false },
    { id: "cameras", label: "Cameras", category: "overlay", visible: false },
    { id: "weather", label: "Weather", category: "overlay", visible: false },
    { id: "incidents", label: "Incidents", category: "overlay", visible: false },
  ]);

  // Initialize the map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // Use default (non-CSP) MapLibre build; set worker URL only if needed
    // maplibregl.setWorkerUrl("/maplibre-gl-csp-worker.js"); // uncomment if serving worker

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
            maxzoom: 19,
          },
        },
        layers: [
          {
            id: "base-osm",
            type: "raster",
            source: "osm",
            paint: { "raster-opacity": 0.85 },
            layout: { visibility: "visible" },
          },
        ],
      },
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      hash: false,
      interactive: true,
      dragRotate: false,
      touchZoomRotate: false,
      attributionControl: { compact: true } as const,
    });

    mapRef.current = map;

    map.on("load", () => {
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
  }, []);

  const setLayerVisibility = useCallback((id: string, visible: boolean) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible } : l))
    );

    if (!mapRef.current) return;
    const map = mapRef.current;

    const layerId = `overlay-${id}`;
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
    }
  }, []);

  const addMarkers = useCallback((
    layerId: string,
    features: Array<{ lng: number; lat: number; title?: string; description?: string }>
  ) => {
    if (!mapRef.current) return;
    const map = mapRef.current;

    const sourceId = `source-${layerId}`;
    const layerIdFull = `overlay-${layerId}`;

    // Create or update source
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
        },
        layout: { visibility: "visible" },
      });
    }

    const source = map.getSource(sourceId) as maplibregl.GeoJSONSource;
    source.setData({
      type: "FeatureCollection",
      features: features.map((f) => ({
        type: "Feature",
        properties: { title: f.title, description: f.description },
        geometry: { type: "Point", coordinates: [f.lng, f.lat] },
      })),
    });
  }, []);

  const clearMarkers = useCallback((layerId: string) => {
    if (!mapRef.current) return;
    const map = mapRef.current;
    const sourceId = `source-${layerId}`;
    if (map.getSource(sourceId)) {
      (map.getSource(sourceId) as maplibregl.GeoJSONSource).setData({
        type: "FeatureCollection",
        features: [],
      });
    }
  }, []);

  const flyTo = useCallback((lng: number, lat: number, zoom?: number) => {
    if (!mapRef.current) return;
    mapRef.current.flyTo({
      center: [lng, lat],
      zoom: zoom ?? 5,
      duration: 1500,
      easing: (t: number) => t * (2 - t),
    });
  }, []);

  const highlightEntity = useCallback((lng: number, lat: number, zoom?: number) => {
    if (!mapRef.current) return;
    mapRef.current.flyTo({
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
      selectedEntity,
      setSelectedEntity,
      highlightEntity,
    }),
    [layers, setLayerVisibility, addMarkers, clearMarkers, flyTo, highlightEntity, isReady, selectedEntity, setSelectedEntity]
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
