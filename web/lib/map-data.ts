/**
 * VEYLSINT map data module.
 *
 * Polls the optional self-hosted FastAPI backend for live map layer data
 * (aviation, maritime, satellites, cameras, weather, incidents) and converts
 * GeoJSON FeatureCollections into MapMarker arrays consumed by the map
 * context's `addMarkers()`.
 *
 * When no backend is configured (public static build), this module is a no-op
 * and layers remain empty — no fabricated data ever appears.
 *
 * Honest contract: polling intervals are conservative (30-120s) to respect
 * free public sources and backend rate limits. Each layer is fetched
 * independently so one slow provider doesn't block the others.
 */

import { getBackendBase, getBackendToken } from "./backend";

const POLL_INTERVALS: Record<string, number> = {
  aviation: 60_000,      // 1 minute — aircraft move fast
  maritime: 120_000,     // 2 minutes — vessels move slower
  satellites: 300_000,   // 5 minutes — TLE propagation is cheap
  cameras: 86_400_000,   // 24 hours — static registry
  weather: 600_000,      // 10 minutes — weather changes slowly
  incidents: 120_000,    // 2 minutes — incidents can appear anytime
};

const LAYERS: string[] = [
  "aviation", "maritime", "satellites", "cameras", "weather", "incidents",
];

export interface ProviderStatus {
  name: string;
  healthy: boolean;
  last_fetch: string | null;
  last_error: string | null;
  record_count: number;
  cache_ttl: number;
  rate_limit: number;
  limitation?: string;
  sources_available?: Array<{ name: string; key_env: string; configured: boolean }>;
  sub_providers?: Record<string, ProviderStatus>;
}

export interface MapStatusResponse {
  providers: Record<string, ProviderStatus>;
  total_records: number;
}

export interface LayerData {
  markers: Array<{
    lng: number;
    lat: number;
    title?: string;
    description?: string;
    type?: string;
    source?: string;
    confidence?: "verified" | "unverified";
  }>;
  status: ProviderStatus | null;
  error: string | null;
  lastUpdated: number | null;
}

export interface MapDataState {
  layers: Record<string, LayerData>;
  combined: MapStatusResponse | null;
  loading: boolean;
  backendConfigured: boolean;
}

/** Convert a GeoJSON FeatureCollection into MapMarker[] */
function geojsonToMarkers(features: Array<{ geometry: any; properties: any }>) {
  return features.map((f) => {
    const p = f.properties || {};
    const coords = f.geometry?.coordinates || [0, 0];
    return {
      lng: Number(coords[0]) || 0,
      lat: Number(coords[1]) || 0,
      title: p.title || p.name || undefined,
      description: p.description || undefined,
      type: p.type || undefined,
      source: p.source || undefined,
      confidence: p.confidence as "verified" | "unverified" | undefined,
    };
  });
}

function headers(): Record<string, string> {
  const token = getBackendToken();
  const h: Record<string, string> = { Accept: "application/json" };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function fetchLayer(layerId: string): Promise<LayerData> {
  const base = getBackendBase();
  if (!base) {
    return { markers: [], status: null, error: "No backend configured", lastUpdated: null };
  }

  const start = Date.now();
  try {
    const res = await fetch(`${base}/api/map/${layerId}`, {
      headers: headers(),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      return {
        markers: [],
        status: null,
        error: `HTTP ${res.status}`,
        lastUpdated: null,
      };
    }
    const data = (await res.json()) as { type: string; features: any[] };
    return {
      markers: geojsonToMarkers(data.features || []),
      status: null,
      error: null,
      lastUpdated: start,
    };
  } catch (e) {
    return {
      markers: [],
      status: null,
      error: e instanceof Error ? e.message : "fetch failed",
      lastUpdated: null,
    };
  }
}

async function fetchStatus(): Promise<MapStatusResponse | null> {
  const base = getBackendBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/map/status`, {
      headers: headers(),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as MapStatusResponse;
  } catch {
    return null;
  }
}

export class MapDataPoller {
  private state: MapDataState;
  private listeners: Set<(state: MapDataState) => void> = new Set();
  private timers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private running = false;

  constructor() {
    this.state = {
      layers: Object.fromEntries(LAYERS.map((l) => [l, { markers: [], status: null, error: null, lastUpdated: null }])),
      combined: null,
      loading: false,
      backendConfigured: false,
    };
  }

  subscribe(listener: (state: MapDataState) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): MapDataState {
    return this.state;
  }

  private emit() {
    for (const fn of this.listeners) fn(this.state);
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.state.backendConfigured = Boolean(getBackendBase());
    this.emit();

    // Initial fetch of all layers + status
    await this.refreshAll();

    // Set up per-layer polling timers
    for (const layer of LAYERS) {
      this.schedule(layer);
    }
  }

  stop() {
    this.running = false;
    for (const [, t] of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  private async schedule(layer: string) {
    if (!this.running) return;
    const delay = POLL_INTERVALS[layer] ?? 60_000;
    this.timers.set(
      layer,
      setTimeout(async () => {
        await this.refreshLayer(layer);
        this.schedule(layer);
      }, delay)
    );
  }

  async refreshAll() {
    if (!getBackendBase()) return;
    await Promise.all(LAYERS.map((l) => this.refreshLayer(l)));
    this.state.combined = await fetchStatus();
    this.emit();
  }

  async refreshLayer(layer: string) {
    if (!getBackendBase()) return;
    this.state.loading = true;
    this.emit();
    try {
      const data = await fetchLayer(layer);
      this.state.layers[layer] = data;
    } finally {
      this.state.loading = false;
      this.emit();
    }
  }
}

// Shared singleton poller instance
export const mapData = new MapDataPoller();
