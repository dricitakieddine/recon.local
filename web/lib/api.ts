// Backend client for the optional self-hosted FastAPI mode.
// In the public static build this module is only used when a backend is configured.
import { getBackendBase, getBackendToken, setBackendToken } from "./backend";

export const API_BASE = getBackendBase();

export function apiBase(): string {
  return getBackendBase();
}

export function getToken(): string {
  return getBackendToken();
}

export function setToken(token: string): void {
  setBackendToken(token);
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getBackendToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function requireBase(): string {
  const base = getBackendBase();
  if (!base) throw new Error("No self-hosted backend is configured. Add one in Settings, or use the browser engine.");
  return base;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(requireBase() + path, {
    headers: authHeaders({ Accept: "application/json" }),
  });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

export async function apiSend<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(requireBase() + path, {
    method,
    headers: authHeaders({ "Content-Type": "application/json", Accept: "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try {
      detail = JSON.stringify(await res.json());
    } catch {
      /* ignore */
    }
    throw new Error(`${method} ${path} -> ${res.status} ${detail}`);
  }
  return res.json() as Promise<T>;
}

export const apiPost = <T,>(path: string, body?: unknown) => apiSend<T>(path, "POST", body);
export const apiPatch = <T,>(path: string, body?: unknown) => apiSend<T>(path, "PATCH", body);
export const apiDelete = <T,>(path: string) => apiSend<T>(path, "DELETE");

/** Build an SSE URL for /api/search. Same-origin (relative) when API_BASE is "". */
export function searchStreamUrl(value: string, type?: string, modules?: string[]): string {
  const base = getBackendBase();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const u = new URL(base + "/api/search", base ? undefined : origin);
  u.searchParams.set("value", value);
  if (type) u.searchParams.set("type", type);
  if (modules && modules.length) u.searchParams.set("modules", modules.join(","));
  const token = getBackendToken();
  if (token) u.searchParams.set("token", token);
  return u.toString();
}
