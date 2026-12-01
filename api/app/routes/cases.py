"""Case workspace: CRUD, findings, notes, tags, stars, timeline."""
from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlmodel import select

from app.core.db import get_session
from app.models import Case, StoredFinding

router = APIRouter(prefix="/api/cases", tags=["cases"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _case_public(c: Case, finding_count: int = 0) -> dict:
    return {
        "id": c.id,
        "title": c.title,
        "query": c.query,
        "selector_type": c.selector_type,
        "notes": c.notes,
        "archived": c.archived,
        "modules_used": c.modules_used_list(),
        "created_at": c.created_at.isoformat() if isinstance(c.created_at, datetime) else str(c.created_at),
        "updated_at": c.updated_at.isoformat() if isinstance(c.updated_at, datetime) else str(c.updated_at),
        "finding_count": finding_count,
    }


class CaseCreate(BaseModel):
    title: str = "Untitled case"
    query: str = ""
    selector_type: str = "username"
    notes: str = ""
    modules_used: list[str] = []


class CaseUpdate(BaseModel):
    title: str | None = None
    query: str | None = None
    selector_type: str | None = None
    notes: str | None = None
    archived: bool | None = None
    modules_used: list[str] | None = None


@router.get("")
def list_cases(
    search: str | None = Query(default=None),
    archived: bool | None = Query(default=None),
) -> dict:
    with get_session() as session:
        stmt = select(Case)
        if archived is not None:
            stmt = stmt.where(Case.archived == archived)
        stmt = stmt.order_by(Case.updated_at.desc())  # type: ignore[attr-defined]
        cases = session.exec(stmt).all()
        out = []
        for c in cases:
            if search:
                s = search.lower()
                if s not in (c.title or "").lower() and s not in (c.query or "").lower() and s not in (c.notes or "").lower():
                    continue
            count = len(session.exec(select(StoredFinding).where(StoredFinding.case_id == c.id)).all())
            out.append(_case_public(c, count))
    return {"cases": out, "count": len(out)}


@router.post("")
def create_case(body: CaseCreate) -> dict:
    with get_session() as session:
        case = Case(
            title=body.title or "Untitled case",
            query=body.query,
            selector_type=body.selector_type,
            notes=body.notes,
            modules_used=json.dumps(body.modules_used),
        )
        session.add(case)
        session.commit()
        session.refresh(case)
        return _case_public(case)


@router.get("/{case_id}")
def get_case(case_id: int) -> dict:
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        findings = session.exec(
            select(StoredFinding).where(StoredFinding.case_id == case_id).order_by(StoredFinding.added_at.desc())  # type: ignore[attr-defined]
        ).all()
        data = _case_public(case, len(findings))
        data["findings"] = [f.to_public() for f in findings]
        return data


@router.patch("/{case_id}")
def update_case(case_id: int, body: CaseUpdate) -> dict:
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        if body.title is not None:
            case.title = body.title
        if body.query is not None:
            case.query = body.query
        if body.selector_type is not None:
            case.selector_type = body.selector_type
        if body.notes is not None:
            case.notes = body.notes
        if body.archived is not None:
            case.archived = body.archived
        if body.modules_used is not None:
            case.modules_used = json.dumps(body.modules_used)
        case.updated_at = _utcnow()
        session.add(case)
        session.commit()
        session.refresh(case)
        return _case_public(case)


@router.delete("/{case_id}")
def delete_case(case_id: int) -> dict:
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        for f in session.exec(select(StoredFinding).where(StoredFinding.case_id == case_id)).all():
            session.delete(f)
        session.delete(case)
        session.commit()
    return {"deleted": case_id}


# ---- findings -------------------------------------------------------------
class FindingIn(BaseModel):
    source: str = ""
    category: str = "misc"
    label: str = ""
    value: str = ""
    url: str | None = None
    confidence: str = "unverified"
    fetched_at: str = ""
    raw_ref: str | None = None
    note: str = ""
    starred: bool = False
    tags: list[str] = []


class FindingUpdate(BaseModel):
    note: str | None = None
    starred: bool | None = None
    tags: list[str] | None = None
    label: str | None = None
    value: str | None = None


@router.post("/{case_id}/findings")
def add_finding(case_id: int, body: FindingIn) -> dict:
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        f = StoredFinding(
            case_id=case_id,
            source=body.source, category=body.category, label=body.label, value=body.value,
            url=body.url, confidence=body.confidence, fetched_at=body.fetched_at,
            raw_ref=body.raw_ref, note=body.note, starred=body.starred, tags=json.dumps(body.tags),
        )
        session.add(f)
        case.updated_at = _utcnow()
        session.add(case)
        session.commit()
        session.refresh(f)
        return f.to_public()


@router.post("/{case_id}/findings/bulk")
def add_findings_bulk(case_id: int, findings: list[FindingIn]) -> dict:
    added = 0
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        for body in findings:
            session.add(StoredFinding(
                case_id=case_id, source=body.source, category=body.category, label=body.label, value=body.value,
                url=body.url, confidence=body.confidence, fetched_at=body.fetched_at, raw_ref=body.raw_ref,
                note=body.note, starred=body.starred, tags=json.dumps(body.tags),
            ))
            added += 1
        case.updated_at = _utcnow()
        session.add(case)
        session.commit()
    return {"added": added}


@router.patch("/{case_id}/findings/{finding_id}")
def update_finding(case_id: int, finding_id: int, body: FindingUpdate) -> dict:
    with get_session() as session:
        f = session.get(StoredFinding, finding_id)
        if f is None or f.case_id != case_id:
            raise HTTPException(status_code=404, detail="finding not found")
        if body.note is not None:
            f.note = body.note
        if body.starred is not None:
            f.starred = body.starred
        if body.tags is not None:
            f.tags = json.dumps(body.tags)
        if body.label is not None:
            f.label = body.label
        if body.value is not None:
            f.value = body.value
        session.add(f)
        session.commit()
        session.refresh(f)
        return f.to_public()


@router.delete("/{case_id}/findings/{finding_id}")
def delete_finding(case_id: int, finding_id: int) -> dict:
    with get_session() as session:
        f = session.get(StoredFinding, finding_id)
        if f is None or f.case_id != case_id:
            raise HTTPException(status_code=404, detail="finding not found")
        session.delete(f)
        session.commit()
    return {"deleted": finding_id}


@router.get("/{case_id}/notes")
def get_notes(case_id: int) -> dict:
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        return {"notes": case.notes}


@router.patch("/{case_id}/notes")
def set_notes(case_id: int, body: dict) -> dict:
    with get_session() as session:
        case = session.get(Case, case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="case not found")
        case.notes = str(body.get("notes", ""))
        case.updated_at = _utcnow()
        session.add(case)
        session.commit()
        return {"notes": case.notes}
