/**
 * Local workspace persistence.
 *
 * The public static build is a single-operator workstation: investigations,
 * cases, notes and preferences live in this browser. Nothing is uploaded.
 */
import type { CaseInfo, Finding, Investigation, Prefs, StoredFinding } from "./types";

const INV_KEY = "veylsint.investigations.v1";
const CASE_KEY = "veylsint.cases.v1";
const PREFS_KEY = "veylsint.prefs.v1";

const MAX_INVESTIGATIONS = 80;

export const DEFAULT_PREFS: Prefs = {
  theme: "dark",
  reduceMotion: false,
  exportFormat: "html",
  exportIncludeRaw: false,
  exportRedact: false,
  defaultSources: [],
};

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode: keep the in-memory UI usable */
  }
}

export function uid(): number {
  return Date.now() + Math.floor(Math.random() * 1000);
}

/* ------------------------------- preferences ------------------------------ */

export function loadPrefs(): Prefs {
  return { ...DEFAULT_PREFS, ...read<Partial<Prefs>>(PREFS_KEY, {}) };
}

export function savePrefs(prefs: Prefs): void {
  write(PREFS_KEY, prefs);
}

/* ------------------------------ investigations ---------------------------- */

export function loadInvestigations(): Investigation[] {
  const list = read<Investigation[]>(INV_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveInvestigation(investigation: Investigation): Investigation[] {
  const list = loadInvestigations().filter((item) => item.id !== investigation.id);
  list.unshift(investigation);
  const capped = list.slice(0, MAX_INVESTIGATIONS);
  write(INV_KEY, capped);
  return capped;
}

export function getInvestigation(id: string): Investigation | undefined {
  return loadInvestigations().find((item) => item.id === id);
}

export function deleteInvestigation(id: string): Investigation[] {
  const list = loadInvestigations().filter((item) => item.id !== id);
  write(INV_KEY, list);
  return list;
}

export function clearInvestigations(): void {
  write(INV_KEY, []);
}

/* ---------------------------------- cases --------------------------------- */

export function loadCases(): CaseInfo[] {
  const list = read<CaseInfo[]>(CASE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveCases(cases: CaseInfo[]): void {
  write(CASE_KEY, cases);
}

export function getCase(id: number): CaseInfo | undefined {
  return loadCases().find((item) => item.id === id);
}

export function createCaseFromInvestigation(investigation: Investigation, title?: string): CaseInfo {
  const id = uid();
  const createdAt = new Date().toISOString();
  const findings: StoredFinding[] = investigation.findings.map((finding, index) => ({
    ...finding,
    id: id + index + 1,
    case_id: id,
    note: finding.note || "",
    starred: false,
    tags: [],
    added_at: createdAt,
  }));
  const caseInfo: CaseInfo = {
    id,
    title: title?.trim() || `${investigation.type}: ${investigation.query}`,
    query: investigation.query,
    selector_type: investigation.type,
    notes: investigation.notes || "",
    archived: false,
    modules_used: investigation.sources,
    created_at: createdAt,
    updated_at: createdAt,
    finding_count: findings.length,
    findings,
  };
  const cases = loadCases();
  cases.unshift(caseInfo);
  saveCases(cases);
  return caseInfo;
}

export function addFindingsToCase(caseId: number, findings: Finding[]): CaseInfo | undefined {
  const cases = loadCases();
  const target = cases.find((item) => item.id === caseId);
  if (!target) return undefined;
  const existing = target.findings || [];
  const base = uid();
  const added: StoredFinding[] = findings.map((finding, index) => ({
    ...finding,
    id: base + index + 1,
    case_id: caseId,
    note: finding.note || "",
    starred: false,
    tags: [],
    added_at: new Date().toISOString(),
  }));
  target.findings = [...existing, ...added];
  target.finding_count = target.findings.length;
  target.updated_at = new Date().toISOString();
  saveCases(cases);
  return target;
}

export function updateCase(caseId: number, patch: Partial<Pick<CaseInfo, "title" | "notes" | "archived">>): CaseInfo | undefined {
  const cases = loadCases();
  const target = cases.find((item) => item.id === caseId);
  if (!target) return undefined;
  Object.assign(target, patch);
  target.updated_at = new Date().toISOString();
  saveCases(cases);
  return target;
}

export function updateStoredFinding(
  caseId: number,
  findingId: number,
  patch: Partial<Pick<StoredFinding, "note" | "starred" | "tags">>
): CaseInfo | undefined {
  const cases = loadCases();
  const target = cases.find((item) => item.id === caseId);
  if (!target) return undefined;
  const finding = target.findings?.find((item) => item.id === findingId);
  if (!finding) return target;
  Object.assign(finding, patch);
  target.updated_at = new Date().toISOString();
  saveCases(cases);
  return target;
}

export function deleteStoredFinding(caseId: number, findingId: number): CaseInfo | undefined {
  const cases = loadCases();
  const target = cases.find((item) => item.id === caseId);
  if (!target) return undefined;
  target.findings = (target.findings || []).filter((item) => item.id !== findingId);
  target.finding_count = target.findings.length;
  target.updated_at = new Date().toISOString();
  saveCases(cases);
  return target;
}

export function deleteCase(caseId: number): CaseInfo[] {
  const cases = loadCases().filter((item) => item.id !== caseId);
  saveCases(cases);
  return cases;
}

export function clearAllLocalData(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(INV_KEY);
  window.localStorage.removeItem(CASE_KEY);
  window.localStorage.removeItem(PREFS_KEY);
}

/* --------------------------------- stats ---------------------------------- */

export interface WorkspaceStats {
  investigations: number;
  findings: number;
  cases: number;
  archived: number;
  last7Days: Array<{ day: string; count: number }>;
  uniqueSelectors: number;
  sourcesUsed: number;
}

export function loadStats(): WorkspaceStats {
  const investigations = loadInvestigations();
  const cases = loadCases();
  const days: Array<{ day: string; count: number }> = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now);
    day.setDate(now.getDate() - i);
    const key = day.toISOString().slice(0, 10);
    days.push({
      day: key,
      count: investigations.filter((item) => item.createdAt.slice(0, 10) === key).length,
    });
  }
  return {
    investigations: investigations.length,
    findings: investigations.reduce((sum, item) => sum + item.findings.length, 0),
    cases: cases.length,
    archived: cases.filter((item) => item.archived).length,
    last7Days: days,
    uniqueSelectors: new Set(investigations.map((item) => `${item.type}:${item.query}`)).size,
    sourcesUsed: new Set(investigations.flatMap((item) => item.sources)).size,
  };
}
