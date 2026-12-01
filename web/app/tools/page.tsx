"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { ModuleInfo } from "@/lib/types";

interface ModulesResponse {
  modules: ModuleInfo[];
  rate_limit: any;
  kill_engaged: boolean;
}

export default function ToolsPage() {
  const [data, setData] = useState<ModulesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try { setData(await apiGet<ModulesResponse>("/api/modules")); } catch { setData(null); } finally { setLoading(false); }
  }
  useEffect(() => { load(); const id = setInterval(load, 4000); return () => clearInterval(id); }, []);

  async function toggle(m: ModuleInfo) { await apiPost(`/api/modules/${m.key}/toggle`, { enabled: !m.enabled }); load(); }

  return (
    <div className="mx-auto max-w-[1200px] px-3 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-sm font-semibold">Tool catalog</h1>
        <span className="text-xs text-muted-foreground">{data?.modules.length ?? 0} modules · adding a module = one new file in <span className="mono">api/app/modules/</span></span>
      </div>

      {/* rate-limit view */}
      {data?.rate_limit && (
        <div className="mb-3 rounded-lg border border-border p-3 text-[11px]">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wide text-muted-foreground">rate limit (token bucket, per host)</span>
            <span className={data.kill_engaged ? "text-destructive" : "text-accent"}>kill: {data.kill_engaged ? "engaged" : "off"}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4 mono text-muted-foreground">
            <span>per-host {String((data.rate_limit as any).rate_per_host_per_sec)}/s</span>
            <span>burst {String((data.rate_limit as any).burst_capacity)}</span>
            <span>global {String((data.rate_limit as any).global_rate_per_sec)}/s</span>
            <span>global burst {String((data.rate_limit as any).global_capacity)}</span>
          </div>
          {Object.keys((data.rate_limit as any).hosts || {}).length > 0 && (
            <div className="mt-2 max-h-32 overflow-y-auto mono text-[10px] text-muted-foreground">
              {Object.entries((data.rate_limit as any).hosts as Record<string, any>).map(([h, v]) => (
                <div key={h} className="flex justify-between border-t border-border/50 py-0.5"><span className="truncate">{h}</span><span>{(v as any).tokens} tok</span></div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-3 py-2 font-medium">enabled</th>
              <th className="px-3 py-2 font-medium">module</th>
              <th className="px-3 py-2 font-medium">accepts</th>
              <th className="px-3 py-2 font-medium">timeout</th>
              <th className="px-3 py-2 font-medium">concurrency</th>
              <th className="px-3 py-2 font-medium">cache TTL</th>
              <th className="px-3 py-2 font-medium">rate/host</th>
              <th className="px-3 py-2 font-medium">source</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data ? <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">loading…</td></tr> :
              (data?.modules ?? []).map((m) => (
                <tr key={m.key} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                  <td className="px-3 py-2"><Switch checked={m.enabled} onCheckedChange={() => toggle(m)} aria-label={`toggle ${m.key}`} /></td>
                  <td className="px-3 py-2">
                    <div className="font-medium">{m.name}</div>
                    <div className="mono text-[10px] text-muted-foreground">{m.key} v{m.version}{m.stub_fixture ? ` · stub ${m.stub_fixture}` : ""}</div>
                    <div className="text-[10px] text-muted-foreground">{m.description}</div>
                  </td>
                  <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{m.selector_types.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}</div></td>
                  <td className="mono px-3 py-2">{m.timeout}s</td>
                  <td className="mono px-3 py-2">{m.concurrency}</td>
                  <td className="mono px-3 py-2">{m.cache_ttl}s</td>
                  <td className="mono px-3 py-2">{m.rate_limit_per_host}/s</td>
                  <td className="px-3 py-2">{m.source_url ? <a href={m.source_url} target="_blank" rel="noreferrer" className="text-accent hover:underline">link</a> : "—"}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
