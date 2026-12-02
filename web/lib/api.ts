// Browser only ever talks to our backend; all outbound requests happen server-side in FastAPI.
// NEXT_PUBLIC_API_BASE: default http://127.0.0.1:8000; set "" to use same-origin /api (Next rewrites -> backend).
const RAW_BASE =
  process.env.NEXT_PUBLIC_API_BASE ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:8000";

export const API_BASE = String(RAW_BASE).replace(/\/$/, "");

// shared-secret (optional). localStorage key overrides build-time NEXT_PUBLIC_APP_TOKEN.
const STORAGE_KEY = "recon.appToken";
export function getToken(): string {
  if (typeof window !== "undefined") {
    const t = window.localStorage.getItem(STORAGE_KEY);
    if (t) return t;
  }
  return process.env.NEXT_PUBLIC_APP_TOKEN || "";
}
export function setToken(t: string): void {
  if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, t);
}
function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const tok = getToken();
  return tok ? { ...extra, Authorization: `Bearer ${tok}` } : extra;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(API_BASE + path, { headers: authHeaders({ Accept: "application/json" }) });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  return res.json();
}

export async function apiSend<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method,
    headers: authHeaders({ "Content-Type": "application/json", Accept: "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try { detail = JSON.stringify(await res.json()); } catch { /* ignore */ }
    throw new Error(`${method} ${path} -> ${res.status} ${detail}`);
  }
  return res.json();
}

export const apiPost = <T>(p: string, b?: unknown) => apiSend<T>(p, "POST", b);
export const apiPatch = <T>(p: string, b?: unknown) => apiSend<T>(p, "PATCH", b);
export const apiDelete = <T>(p: string) => apiSend<T>(p, "DELETE");

/** Build an SSE URL for /api/search. Same-origin (relative) when API_BASE is "". */
export function searchStreamUrl(value: string, type?: string, modules?: string[]): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const u = new URL(API_BASE + "/api/search", API_BASE ? undefined : origin);
  u.searchParams.set("value", value);
  if (type) u.searchParams.set("type", type);
  if (modules && modules.length) u.searchParams.set("modules", modules.join(","));
  const tok = getToken();
  if (tok) u.searchParams.set("token", tok);
  return u.toString();
}
