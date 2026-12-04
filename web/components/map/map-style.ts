/**
 * VEYLSINT dark intelligence map style.
 *
 * Built for MapLibre GL JS. Uses only free, no-API-key tile sources.
 * All layers are optional and toggleable from the layer panel.
 *
 * Tile source policy:
 *  * Base tiles: CartoDB Dark Matter (free, attribution required).
 *    https://carto.com/attributions
 *  * No paid provider, no mandatory key, no assumed unlimited quota.
 *  * Providers can be swapped via `setBaseStyle()` in the map context.
 *
 * Honest data contract: this file defines the visual style only. It never
 * fabricates markers, tracks, or incidents. All feature data is populated
 * by the live data modules (see map-data.ts) and cleared when unavailable.
 */

export interface MapLayerDef {
  id: string;
  label: string;
  category: "base" | "overlay" | "marker";
  visible: boolean;
  opacity?: number;
  description?: string;
}

export interface MapMarker {
  lng: number;
  lat: number;
  title?: string;
  description?: string;
  type?: string;
  source?: string;
  confidence?: "verified" | "unverified";
}

export const DEFAULT_LAYERS: MapLayerDef[] = [
  {
    id: "boundaries",
    label: "Country & City Boundaries",
    category: "overlay",
    visible: true,
    description: "Administrative boundaries from OpenStreetMap.",
  },
  {
    id: "aviation",
    label: "Aircraft (OpenSky / ADS-B)",
    category: "overlay",
    visible: false,
    description: "Live aircraft positions from OpenSky Network and ADS-B exchange.",
  },
  {
    id: "maritime",
    label: "Vessels (AIS)",
    category: "overlay",
    visible: false,
    description: "Live vessel positions from public AIS feeds.",
  },
  {
    id: "satellites",
    label: "Satellites (Celestrak)",
    category: "overlay",
    visible: false,
    description: "Satellite positions from public orbital data (Celestrak TLE).",
  },
  {
    id: "cameras",
    label: "Public Cameras",
    category: "overlay",
    visible: false,
    description: "Publicly accessible camera feeds (Algeria priority, legal only).",
  },
  {
    id: "weather",
    label: "Weather",
    category: "overlay",
    visible: false,
    description: "Weather observations from Open-Meteo (no API key).",
  },
  {
    id: "incidents",
    label: "Incidents (USGS / GDACS / NOAA)",
    category: "overlay",
    visible: false,
    description: "Earthquakes, disasters, and public safety incidents.",
  },
];

/**
 * Dark base style using CartoDB Dark Matter raster tiles.
 * Already dark — no tint layer needed so overlays remain visible.
 */
export const DARK_BASE_STYLE: any = {
  version: 8,
  sources: {
    carto_dark: {
      type: "raster",
      tiles: ["https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors © CARTO",
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: "base-carto-dark",
      type: "raster",
      source: "carto_dark",
      paint: { "raster-opacity": 1 },
      layout: { visibility: "visible" },
    },
  ],
};

/**
 * Layer paint presets for the dark theme.
 * Signal green (aircraft), blue (vessel), purple (satellite), amber (camera),
 * cyan (weather), red (incident).
 */
export const LAYER_PAINTS: Record<string, any> = {
  aircraft: {
    "circle-radius": 4,
    "circle-color": "#4ade80",
    "circle-stroke-color": "#040705",
    "circle-stroke-width": 1,
    "circle-opacity": 0.9,
  },
  vessel: {
    "circle-radius": 5,
    "circle-color": "#60a5fa",
    "circle-stroke-color": "#040705",
    "circle-stroke-width": 1,
    "circle-opacity": 0.85,
  },
  satellite: {
    "circle-radius": 3,
    "circle-color": "#a78bfa",
    "circle-stroke-color": "#040705",
    "circle-stroke-width": 1,
    "circle-opacity": 0.8,
  },
  camera: {
    "circle-radius": 6,
    "circle-color": "#fbbf24",
    "circle-stroke-color": "#040705",
    "circle-stroke-width": 1.5,
    "circle-opacity": 0.9,
  },
  weather: {
    "circle-radius": 4,
    "circle-color": "#38bdf8",
    "circle-stroke-color": "#040705",
    "circle-stroke-width": 1,
    "circle-opacity": 0.8,
  },
  incident: {
    "circle-radius": 6,
    "circle-color": "#f87171",
    "circle-stroke-color": "#040705",
    "circle-stroke-width": 1.5,
    "circle-opacity": 0.9,
  },
};

/**
 * Free tile source options (no key required). Attribution required for OSM/CARTO.
 */
export const TILE_SOURCES = {
  carto_dark: {
    name: "CartoDB Dark Matter",
    url: "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "© OpenStreetMap contributors © CARTO",
  },
  osm: {
    name: "OpenStreetMap",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors",
  },
  osm_hot: {
    name: "OSM Humanitarian",
    url: "https://tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors",
  },
} as const;