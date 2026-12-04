/**
 * Optional self-hosted FastAPI connection.
 *
 * The public GitHub Pages build is static: by default it runs the browser
 * keyless engine and stores investigations in localStorage. An operator can
 * attach their own FastAPI instance at runtime from Settings (URL + optional
 * APP_TOKEN). Credentials never enter the repository or the build.
 */
const BASE_KEY = "veylsint.backend";
const TOKEN_KEY = "veylsint.token";

export function getBackendBase(): string {
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(BASE_KEY);
    if (stored !== null) return stored.replace(/\/+$/, "");
  }
  const env = process.env.NEXT_PUBLIC_API_BASE;
  return env ? String(env).replace(/\/+$/, "") : "";
}

export function setBackendBase(value: string): void {
  if (typeof window === "undefined") return;
  const clean = value.trim().replace(/\/+$/, "");
  if (clean) window.localStorage.setItem(BASE_KEY, clean);
  else window.localStorage.removeItem(BASE_KEY);
}

export function getBackendToken(): string {
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(TOKEN_KEY);
    if (stored !== null) return stored;
  }
  // Never fall back to a build-time env var: a static public frontend must
  // never contain a shared secret. The operator sets the token at runtime
  // via Settings and it lives only in localStorage.
  return "";
}

export function setBackendToken(value: string): void {
  if (typeof window === "undefined") return;
  const clean = value.trim();
  if (clean) window.localStorage.setItem(TOKEN_KEY, clean);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export function backendEnabled(): boolean {
  return Boolean(getBackendBase());
}

export async function testBackend(base: string, token: string): Promise<{ ok: boolean; message: string }> {
  const url = `${base.replace(/\/+$/, "")}/api/health`;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}`, Accept: "application/json" } : { Accept: "application/json" },
      signal: ctl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
    const data = (await res.json()) as { status?: string; version?: string; module_count?: number };
    return {
      ok: data.status === "ok",
      message: `Backend ${data.version || ""} · ${data.module_count ?? 0} modules`,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "unreachable" };
  }
}
