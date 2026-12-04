/**
 * VEYLSINT — THE WORLD OF OPEN INTELLIGENCE.
 *
 * Two build modes:
 *  1. Self-hosted (default): Next.js server + FastAPI rewrite at /api.
 *  2. GitHub Pages: `GITHUB_PAGES=true` -> static export, basePath /veylsint.
 *
 * The static build uses the browser-native keyless engine (lib/osint.ts) and
 * localStorage workspace. The FastAPI backend is preserved for self-hosting and
 * can be attached at runtime from Settings.
 */
const isStatic =
  process.env.GITHUB_PAGES === "true" || process.env.STATIC_EXPORT === "true";

const basePath =
  process.env.NEXT_PUBLIC_BASE_PATH ?? (isStatic ? "/veylsint" : "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Android/Termux has no native @next/swc-android-arm64 -> SWC WASM fallback ONLY there.
  experimental: { useWasmBinary: process.platform === "android" },

  ...(basePath ? { basePath } : {}),

  ...(isStatic
    ? {
        output: "export",
        trailingSlash: true,
        images: { unoptimized: true },
        // GitHub Pages serves static files only; no server rewrites.
      }
    : {
        // One public origin proxies /api to the local FastAPI backend (no CORS pain).
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: `${process.env.API_INTERNAL_URL || "http://127.0.0.1:8000"}/api/:path*`,
            },
          ];
        },
      }),
};

export default nextConfig;
