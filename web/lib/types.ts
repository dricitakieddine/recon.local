export type Confidence = "verified" | "unverified";
export type SelectorType = "username" | "email" | "domain" | "ip" | "phone" | "image" | "url";

export interface Finding {
  source: string;
  category: string;
  label: string;
  value: string;
  url: string | null;
  confidence: Confidence;
  fetched_at: string;
  raw_ref: string | null;
}

export interface StoredFinding extends Finding {
  id: number;
  case_id: number;
  note: string;
  starred: boolean;
  tags: string[];
  added_at: string;
}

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

export interface SSEEvent {
  event: string;
  data: any;
}
