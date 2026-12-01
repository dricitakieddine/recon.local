"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiGet, apiPatch, apiPost } from "@/lib/api";

interface Settings {
  module_timeout: number;
  global_concurrency: number;
  module_concurrency: number;
  rate_per_host: number;
  rate_burst: number;
  global_rate: number;
  global_burst: number;
  cache_ttl: number;
  cache_ttls: Record<string, number>;
  cache_enabled: boolean;
  proxy: string | null;
  user_agent: string;
  stub_mode: boolean;
  export_format: string;
  export_include_raw: boolean;
  export_redact: boolean;
  cache_stats?: any;
}

export default function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);

  async function load() { try { setS(await apiGet<Settings>("/api/settings")); } catch { /* ignore */ } }
  useEffect(() => { load(); }, []);

  function set<K extends keyof Settings>(k: K, v: Settings[K]) { setS((x) => (x ? { ...x, [k]: v } : x)); }

  async function save() {
    if (!s) return;
    await apiPatch("/api/settings", {
      module_timeout: s.module_timeout, global_concurrency: s.global_concurrency, module_concurrency: s.module_concurrency,
      rate_per_host: s.rate_per_host, rate_burst: s.rate_burst, global_rate: s.global_rate, global_burst: s.global_burst,
      cache_ttl: s.cache_ttl, cache_ttls: s.cache_ttls, cache_enabled: s.cache_enabled, proxy: s.proxy ?? "",
      user_agent: s.user_agent, stub_mode: s.stub_mode, export_format: s.export_format,
      export_include_raw: s.export_include_raw, export_redact: s.export_redact,
    });
    setSaved(true); setTimeout(() => setSaved(false), 1500); load();
  }

  async function clearCache(module?: string) { await apiPost(`/api/settings/cache/clear${module ? `?module=${module}` : ""}`); load(); }

  if (!s) return <div className="px-3 py-4 text-xs text-muted-foreground">loading…</div>;

  return (
    <div className="mx-auto max-w-[900px] space-y-4 px-3 py-4">
      <div className="flex items-center justify-between">
        <h1 className="text-sm font-semibold">Settings</h1>
        <div className="flex items-center gap-2">{saved && <span className="text-xs text-accent">saved</span>}<Button size="sm" onClick={save}>save</Button></div>
      </div>

      <Section title="Concurrency & timeout">
        <Num label="module hard timeout (s)" v={s.module_timeout} on={(n) => set("module_timeout", n)} />
        <Num label="global concurrency" v={s.global_concurrency} on={(n) => set("global_concurrency", n)} />
        <Num label="per-module concurrency" v={s.module_concurrency} on={(n) => set("module_concurrency", n)} />
      </Section>

      <Section title="Rate limit (token bucket, per host)">
        <Num label="per-host rate (/s)" v={s.rate_per_host} on={(n) => set("rate_per_host", n)} step={0.5} />
        <Num label="per-host burst" v={s.rate_burst} on={(n) => set("rate_burst", n)} />
        <Num label="global rate (/s)" v={s.global_rate} on={(n) => set("global_rate", n)} step={0.5} />
        <Num label="global burst" v={s.global_burst} on={(n) => set("global_burst", n)} />
      </Section>

      <Section title="Response cache">
        <div className="flex items-center justify-between"><Label>cache enabled</Label><Switch checked={s.cache_enabled} onCheckedChange={(v) => set("cache_enabled", v)} /></div>
        <Num label="default TTL (s)" v={s.cache_ttl} on={(n) => set("cache_ttl", n)} />
        <div className="space-y-1.5">
          <Label className="text-xs">per-module TTL (s)</Label>
          {Object.entries(s.cache_ttls).map(([mk, ttl]) => (
            <div key={mk} className="flex items-center gap-2">
              <span className="mono w-28 text-xs text-muted-foreground">{mk}</span>
              <Input type="number" value={ttl} className="h-8 w-28 text-xs" onChange={(e) => set("cache_ttls", { ...s.cache_ttls, [mk]: Number(e.target.value) })} />
            </div>
          ))}
        </div>
        <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => clearCache()}>clear all cache</Button></div>
        {s.cache_stats && <p className="mono text-[11px] text-muted-foreground">{s.cache_stats.entries} entries · {s.cache_stats.live} live · {s.cache_stats.bytes} bytes</p>}
      </Section>

      <Section title="Outbound">
        <div className="space-y-1.5"><Label className="text-xs">proxy string (http://host:port, optional)</Label><Input value={s.proxy ?? ""} onChange={(e) => set("proxy", e.target.value || null)} placeholder="http://127.0.0.1:8080" className="font-mono" /></div>
        <div className="space-y-1.5"><Label className="text-xs">User-Agent</Label><Input value={s.user_agent} onChange={(e) => set("user_agent", e.target.value)} className="font-mono" /></div>
      </Section>

      <Section title="Offline / testing">
        <div className="flex items-center justify-between"><Label>stub mode (return shipped fixtures; no network)</Label><Switch checked={s.stub_mode} onCheckedChange={(v) => set("stub_mode", v)} /></div>
      </Section>

      <Section title="Export defaults">
        <div className="flex items-center gap-2"><Label className="text-xs">format</Label>
          <select value={s.export_format} onChange={(e) => set("export_format", e.target.value)} className="h-8 rounded border border-input bg-background px-2 text-xs">
            <option value="json">json</option><option value="csv">csv</option><option value="html">html</option>
          </select>
        </div>
        <div className="flex items-center justify-between"><Label>include raw in export</Label><Switch checked={s.export_include_raw} onCheckedChange={(v) => set("export_include_raw", v)} /></div>
        <div className="flex items-center justify-between"><Label>redact values in export</Label><Switch checked={s.export_redact} onCheckedChange={(v) => set("export_redact", v)} /></div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="space-y-3 rounded-lg border border-border p-3"><h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>{children}</div>;
}
function Num({ label, v, on, step }: { label: string; v: number; on: (n: number) => void; step?: number }) {
  return <div className="flex items-center justify-between gap-2"><Label className="text-xs">{label}</Label><Input type="number" value={v} step={step ?? 1} className="h-8 w-28 text-xs" onChange={(e) => on(Number(e.target.value))} /></div>;
}
