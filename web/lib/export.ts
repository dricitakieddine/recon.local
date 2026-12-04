import type { CaseInfo, Finding, Investigation } from "./types";

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

export function downloadText(filename: string, content: string, mime: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function openHTML(content: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
}

function findingsRows(findings: Finding[]): string {
  return findings
    .map(
      (finding) => `<tr>
        <td class="dot ${finding.confidence === "verified" ? "verified" : "unverified"}"></td>
        <td>${esc(finding.category)}</td>
        <td>${esc(finding.label)}</td>
        <td class="mono">${esc(finding.value)}</td>
        <td>${esc(finding.source)}</td>
        <td>${finding.url ? `<a href="${esc(finding.url)}">${esc(finding.url)}</a>` : "—"}</td>
        <td class="mono small">${esc(finding.fetched_at)}</td>
      </tr>`
    )
    .join("");
}

function reportShell(title: string, subtitle: string, body: string, findings: Finding[]): string {
  const sources = [...new Set(findings.map((finding) => finding.source))].sort();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} — VEYLSINT</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #050806; color: #e7f0ea; font: 14px/1.55 ui-sans-serif, system-ui, Segoe UI, sans-serif; }
  .wrap { max-width: 1100px; margin: 0 auto; padding: 40px 24px 64px; }
  header { border-bottom: 1px solid #1a2a21; padding-bottom: 20px; margin-bottom: 24px; }
  .brand { font: 600 13px ui-monospace, monospace; letter-spacing: .28em; color: #4ade80; }
  h1 { font-size: 26px; margin: 10px 0 4px; letter-spacing: -.02em; }
  .sub { color: #8ea79a; font-size: 12px; }
  .meta { display: flex; flex-wrap: wrap; gap: 10px 24px; margin: 18px 0; padding: 14px; border: 1px solid #1a2a21; border-radius: 8px; background: #080d0a; font: 11px ui-monospace, monospace; color: #8ea79a; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; color: #8ea79a; font-weight: 500; border-bottom: 1px solid #1a2a21; padding: 8px 6px; }
  td { border-bottom: 1px solid #101a14; padding: 7px 6px; vertical-align: top; }
  td.mono, .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .small { font-size: 10px; color: #6d8477; }
  a { color: #4ade80; text-decoration: none; word-break: break-all; }
  .dot { width: 1px; }
  .dot.verified { background: #4ade80; box-shadow: 0 0 6px #4ade80; }
  .dot.unverified { background: #52665b; }
  .note { margin-top: 28px; border-top: 1px solid #1a2a21; padding-top: 16px; color: #8ea79a; font-size: 11px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .16em; color: #8ea79a; margin: 30px 0 10px; }
  @media print { body { background: #fff; color: #111; } .wrap { padding: 0; } .brand { color: #067a3d; } .meta, .note { background: #f5f7f6; color: #333; } a { color: #067a3d; } th, td { border-color: #ddd; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">VEYLSINT · THE WORLD OF OPEN INTELLIGENCE</div>
    <h1>${esc(title)}</h1>
    <div class="sub">${esc(subtitle)}</div>
  </header>
  ${body}
  <h2>Sources used</h2>
  <p class="sub">${sources.map(esc).join(" · ") || "—"}</p>
  <div class="note">
    <strong>Methodology and limits.</strong> A green dot means the value was read directly from the named authoritative source.
    A grey dot means the value is third-party enrichment, inference, a search match or a manual verification link.
    Absence of a finding is not proof of absence. OSINT can be incomplete, stale, rate-limited or wrong — verify independently.
    VEYLSINT does not fabricate results. Generated ${esc(new Date().toISOString())}.
  </div>
</div>
</body>
</html>`;
}

export function caseToJSON(caseInfo: CaseInfo): string {
  return JSON.stringify(
    {
      brand: "VEYLSINT",
      tagline: "THE WORLD OF OPEN INTELLIGENCE",
      exported_at: new Date().toISOString(),
      case: caseInfo,
    },
    null,
    2
  );
}

export function caseToCSV(caseInfo: CaseInfo): string {
  const header = ["confidence", "category", "label", "value", "source", "url", "fetched_at", "note", "starred", "tags"];
  const rows = [header.join(",")];
  for (const finding of caseInfo.findings || []) {
    rows.push(
      [
        finding.confidence,
        finding.category,
        finding.label,
        finding.value,
        finding.source,
        finding.url || "",
        finding.fetched_at,
        finding.note || "",
        finding.starred ? "yes" : "no",
        (finding.tags || []).join(" "),
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return rows.join("\r\n");
}

export function caseToHTML(caseInfo: CaseInfo): string {
  const findings = caseInfo.findings || [];
  const body = `<div class="meta">
    <span>CASE #${esc(caseInfo.id)}</span>
    <span>QUERY ${esc(caseInfo.query || "—")}</span>
    <span>TYPE ${esc(caseInfo.selector_type)}</span>
    <span>FINDINGS ${findings.length}</span>
    <span>UPDATED ${esc(caseInfo.updated_at)}</span>
  </div>
  ${caseInfo.notes ? `<h2>Analyst notes</h2><p class="mono">${esc(caseInfo.notes).replace(/\n/g, "<br/>")}</p>` : ""}
  <h2>Findings</h2>
  <table>
    <thead><tr><th></th><th>Category</th><th>Label</th><th>Value</th><th>Source</th><th>Source URL</th><th>Fetched</th></tr></thead>
    <tbody>${findingsRows(findings)}</tbody>
  </table>`;
  return reportShell(caseInfo.title, `Case file · ${findings.length} findings · VEYLSINT static workspace`, body, findings);
}

export function investigationToJSON(investigation: Investigation): string {
  return JSON.stringify(
    {
      brand: "VEYLSINT",
      tagline: "THE WORLD OF OPEN INTELLIGENCE",
      exported_at: new Date().toISOString(),
      investigation,
    },
    null,
    2
  );
}

export function investigationToCSV(investigation: Investigation): string {
  const header = ["confidence", "category", "label", "value", "source", "url", "fetched_at", "note"];
  const rows = [header.join(",")];
  for (const finding of investigation.findings) {
    rows.push(
      [finding.confidence, finding.category, finding.label, finding.value, finding.source, finding.url || "", finding.fetched_at, finding.note || ""]
        .map(csvCell)
        .join(",")
    );
  }
  return rows.join("\r\n");
}

export function investigationToHTML(investigation: Investigation): string {
  const body = `<div class="meta">
    <span>INVESTIGATION ${esc(investigation.id)}</span>
    <span>QUERY ${esc(investigation.query)}</span>
    <span>TYPE ${esc(investigation.type)}</span>
    <span>FINDINGS ${investigation.findings.length}</span>
    <span>SOURCES ${investigation.sources.length}</span>
    <span>DURATION ${esc(investigation.durationMs ?? 0)}ms</span>
  </div>
  ${investigation.notes ? `<h2>Analyst notes</h2><p class="mono">${esc(investigation.notes).replace(/\n/g, "<br/>")}</p>` : ""}
  <h2>Findings</h2>
  <table>
    <thead><tr><th></th><th>Category</th><th>Label</th><th>Value</th><th>Source</th><th>Source URL</th><th>Fetched</th></tr></thead>
    <tbody>${findingsRows(investigation.findings)}</tbody>
  </table>`;
  return reportShell(`${investigation.type}: ${investigation.query}`, `Investigation report · ${investigation.findings.length} findings · VEYLSINT`, body, investigation.findings);
}

export function exportInvestigation(investigation: Investigation, format: "json" | "csv" | "html"): void {
  const slug = `${investigation.type}-${investigation.query.replace(/[^a-z0-9.-]+/gi, "-").slice(0, 48)}-${stamp()}`;
  if (format === "json") downloadText(`${slug}.json`, investigationToJSON(investigation), "application/json");
  else if (format === "csv") downloadText(`${slug}.csv`, investigationToCSV(investigation), "text/csv");
  else openHTML(investigationToHTML(investigation));
}

export function exportCase(caseInfo: CaseInfo, format: "json" | "csv" | "html"): void {
  const slug = `case-${caseInfo.id}-${stamp()}`;
  if (format === "json") downloadText(`${slug}.json`, caseToJSON(caseInfo), "application/json");
  else if (format === "csv") downloadText(`${slug}.csv`, caseToCSV(caseInfo), "text/csv");
  else openHTML(caseToHTML(caseInfo));
}
