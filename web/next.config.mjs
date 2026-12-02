/** @type {import('next').NextConfig} */
const nextConfig = {
  // Android/Termux has no native @next/swc-android-arm64; use SWC WASM fallback.
  experimental: { useWasmBinary: true },
  // One public origin can proxy /api to the local FastAPI backend (no CORS pain).
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${process.env.API_INTERNAL_URL || "http://127.0.0.1:8000"}/api/:path*` },
    ];
  },
};

export default nextConfig;
