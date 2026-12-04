export type Confidence = "verified" | "unverified";

export type SelectorType =
  | "username"
  | "email"
  | "domain"
  | "ip"
  | "phone"
  | "image"
  | "url"
  | "name"
  | "query";

export interface Finding {
  source: string;
  category: string;
  label: string;
  value: string;
  url: string | null;
  confidence: Confidence;
  fetched_at: string;
  raw_ref: string | null;
  note?: string;
}

export interface StoredFinding extends Finding {
  id: number;
  case_id: number;
  note: string;
  starred: boolean;
  tags: string[];
  added_at: string;
}

/** Backend module descriptor (kept for the self-hosted FastAPI mode). */
export interface ModuleInfo {
  key: string;
  name: string;
  description: string;
  version: string;
  selector_types: SelectorType[];
  accepts: SelectorType[];
  timeout: number;
  concurrency: number;
  internal_concurrency: number;
  cache_ttl: number;
  rate_limit_per_host: number;
  source_url: string | null;
  stub_fixture: string | null;
  enabled: boolean;
}

export interface CaseInfo {
  id: number;
  title: string;
  query: string;
  selector_type: string;
  notes: string;
  archived: boolean;
  modules_used: string[];
  created_at: string;
  updated_at: string;
  finding_count: number;
  findings?: StoredFinding[];
}

export type ModuleStatus = "ok" | "timeout" | "error" | "killed" | "disabled" | "unsupported";

/** Browser-engine source descriptor. */
export interface SourceInfo {
  key: string;
  name: string;
  description: string;
  category: string;
  provider: string;
  homepage: string;
  types: SelectorType[];
  /** Public/keyless source. */
  keyless: boolean;
  /** Runs directly in the browser (CORS-friendly). */
  browser: boolean;
  /** Mirrored by the self-hosted FastAPI backend. */
  backend: boolean;
  /** Requires an optional external credential for full results. */
  optionalKey?: boolean;
  notes?: string;
}

export type SourceStatus = "idle" | "running" | "ok" | "error" | "stopped" | "skipped";

export interface SourceState {
  key: string;
  name: string;
  status: SourceStatus;
  count: number;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
}

export interface Investigation {
  id: string;
  query: string;
  type: SelectorType;
  createdAt: string;
  finishedAt?: string;
  durationMs?: number;
  findings: Finding[];
  sources: string[];
  sourceRuns: SourceState[];
  notes: string;
  status: "running" | "complete" | "error" | "stopped";
  mode: "browser" | "backend";
}

export interface Prefs {
  theme: "dark" | "light";
  reduceMotion: boolean;
  exportFormat: "json" | "csv" | "html";
  exportIncludeRaw: boolean;
  exportRedact: boolean;
  defaultSources: string[];
}

export interface PasswordCheck {
  prefix: string;
  count: number;
  checkedAt: string;
}
