"""Per-case exports: JSON, CSV, printable HTML report (browser print -> PDF).

Report includes query, timestamp, module list, and a methodology footer.
"""
from __future__ import annotations

import csv
import html
import io
import json
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse
from sqlmodel import select

from app.core.db import get_session
from app.models import Case, StoredFinding

router = APIRouter(prefix="/api/cases", tags=["exports"])

METHODOLOGY = (
    "recon.local aggregates facts from free, keyless public sources. Each finding "
    "records its source URL, fetch time, confidence (verified = read directly from an "
    "authoritative source; unverified = inferred/heuristic or single-source and NOT "
    "corroborated), and a raw_ref pointing to a stored copy of the raw response "
    "(truncated to 64 KB per fetch). No inference is presented as fact; anything not "
    "directly verified is marked unverified. Absence of a finding does not prove "
    "absence of a fact. Timeouts, rate-limits, captchas, and empty results are "
    "recorded, not hidden. This report is generated locally; no paid APIs are used. "
    "OSINT output may be incomplete, outdated, or wrong; verify independently before "
    "acting. Use only on targets you are authorized to investigate; respect privacy "
    "and applicable law."
)


def _load_case(session, case_id: int) -> tuple[Case, list[StoredFinding]]:
    case = session.get(Case, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="case not found")
    findings = session.exec(
        select(StoredFinding).where(StoredFinding.case_id == case_id).order_by(StoredFinding.added_at)  # type: ignore[attr-defined]
    ).all()
    return case, list(findings)


def _module_list(case: Case, findings: list[StoredFinding]) -> list[str]:
    mods = set(case.modules_used_list())
    mods.update(f.source for f in findings if f.source)
    return sorted(mods)


def _case_payload(case: Case, findings: list[StoredFinding]) -> dict:
    return {
        "query": case.query,
        "selector_type": case.selector_type,
        "title": case.title,
        "notes": case.notes,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "case_created_at": case.created_at.isoformat() if isinstance(case.created_at, datetime) else str(case.created_at),
        "module_list": _module_list(case, findings),
        "finding_count": len(findings),
        "findings": [f.to_public() for f in findings],
        "methodology": METHODOLOGY,
        "generator": "recon.local",
    }


@router.get("/{case_id}/export.json")
def export_json(case_id: int) -> JSONResponse:
    with get_session() as session:
        case, findings = _load_case(session, case_id)
        payload = _case_payload(case, findings)
    return JSONResponse(
        payload,
        headers={"Content-Disposition": f'attachment; filename="recon-case-{case_id}.json"'},
    )


@router.get("/{case_id}/export.csv")
def export_csv(case_id: int) -> PlainTextResponse:
    with get_session() as session:
        case, findings = _load_case(session, case_id)
        rows = [f.to_public() for f in findings]
        query = case.query
        ts = datetime.now(timezone.utc).isoformat()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["query", "timestamp", "source", "category", "label", "value", "url",
                     "confidence", "fetched_at", "raw_ref", "note", "starred", "tags"])
    for r in rows:
        writer.writerow([
            query, ts, r["source"], r["category"], r["label"], r["value"], r.get("url") or "",
            r["confidence"], r["fetched_at"], r.get("raw_ref") or "", r.get("note", ""),
            "true" if r.get("starred") else "false", "|".join(r.get("tags", [])),
        ])
    return PlainTextResponse(
        buf.getvalue(), media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="recon-case-{case_id}.csv"'},
    )


def _render_html(case: Case, findings: list[StoredFinding]) -> str:
    payload = _case_payload(case, findings)
    e = html.escape
    rows = []
    for f in payload["findings"]:
        conf = "verified" if f["confidence"] == "verified" else "unverified"
        url = f.get("url") or ""
        url_html = f'<a href="{e(url)}">{e(url)}</a>' if url else ""
        rows.append(
            "<tr>"
            f"<td class='conf {conf}'><span class='dot'></span>{conf}</td>"
            f"<td class='mono'>{e(f['source'])}</td>"
            f"<td class='mono'>{e(f['category'])}</td>"
            f"<td>{e(f['label'])}</td>"
            f"<td class='mono'>{e(f['value'])}</td>"
            f"<td class='src'>{url_html}<br><span class='muted'>fetched {e(f['fetched_at'])}</span></td>"
            f"<td class='mono muted'>{e(f.get('raw_ref') or '')}</td>"
            f"<td>{e(f.get('note',''))}{(' ' + '#' + ' #'.join(map(e,f.get('tags',[])))) if f.get('tags') else ''}</td>"
            "</tr>"
        )
    rows_html = "\n".join(rows) or "<tr><td colspan='8' class='muted'>No findings.</td></tr>"
    notes = f"<section class='notes'><h2>Analyst notes</h2><pre>{e(case.notes)}</pre></section>" if case.notes else ""
    modules = ", ".join(map(e, payload["module_list"])) or "(none)"
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>recon.local — {e(case.title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  :root {{ color-scheme: light; }}
  body {{ font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; margin: 2rem; color:#111; }}
  .mono {{ font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }}
  h1 {{ font-size: 1.5rem; margin: 0 0 .25rem; }}
  h2 {{ font-size: 1.1rem; margin: 1.5rem 0 .5rem; }}
  .muted {{ color:#666; }} .meta {{ color:#444; margin:.25rem 0 1rem; }}
  table {{ border-collapse: collapse; width: 100%; }}
  th, td {{ border: 1px solid #ddd; padding: 4px 6px; text-align: left; vertical-align: top; }}
  th {{ background:#f4f4f4; font-weight:600; }}
  td.src {{ font-size: 11px; word-break: break-all; }}
  .dot {{ display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:5px; }}
  .conf.verified .dot {{ background:#1a7f37; }} .conf.unverified .dot {{ background:#9a6700; }}
  .notes pre {{ white-space: pre-wrap; background:#f7f7f7; padding:.5rem; border:1px solid #eee; }}
  footer {{ margin-top:2rem; padding-top:1rem; border-top:1px solid #ccc; color:#555; font-size:12px; }}
  @media print {{ body {{ margin:0; }} a {{ color:inherit; text-decoration:none; }} }}
</style></head>
<body>
  <header>
    <h1>{e(case.title)}</h1>
    <p class="meta mono">query: {e(case.query)} &middot; type: {e(case.selector_type)}</p>
    <p class="meta">generated {e(payload['timestamp'])} &middot; case created {e(payload['case_created_at'])}</p>
    <p class="meta">modules: {modules}</p>
    <p class="meta">{payload['finding_count']} findings</p>
  </header>
  {notes}
  <section>
    <h2>Findings</h2>
    <table>
      <thead><tr><th>confidence</th><th>source</th><th>category</th><th>label</th><th>value</th><th>source URL / fetched</th><th>raw_ref</th><th>notes / tags</th></tr></thead>
      <tbody>{rows_html}</tbody>
    </table>
  </section>
  <footer>
    <h2>Methodology</h2>
    <p>{e(METHODOLOGY)}</p>
    <p class="muted">recon.local — self-hosted OSINT workspace. Print to PDF with your browser (Ctrl/Cmd+P).</p>
  </footer>
</body></html>"""


@router.get("/{case_id}/export.html")
def export_html(case_id: int) -> HTMLResponse:
    with get_session() as session:
        case, findings = _load_case(session, case_id)
        doc = _render_html(case, findings)
    return HTMLResponse(
        doc,
        headers={"Content-Disposition": f'inline; filename="recon-case-{case_id}.html"'},
    )
