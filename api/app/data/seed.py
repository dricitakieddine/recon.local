"""Seed 3 demo cases. Run: `python -m app.data.seed` (or `make seed`)."""
from __future__ import annotations

import json
from datetime import datetime, timezone

from sqlmodel import Session

from app.core.db import engine, init_db
from app.models import Case, StoredFinding

UTC = timezone.utc


def _f(case_id: int, **kw):  # noqa: ANN202
    return StoredFinding(case_id=case_id, **kw)


def seed() -> None:
    init_db()
    now = datetime.now(UTC).isoformat()

    with Session(engine) as session:
        # --- Case 1: username ----------------------------------------------
        c1 = Case(title="Demo: username 'example'", query="example", selector_type="username",
                  notes="Seeded demo case. Username existence is unverified; reachable != owned.",
                  modules_used=json.dumps(["username"]))
        session.add(c1); session.flush()
        session.add(_f(c1.id, source="username", category="profile", label="GitHub", value="https://github.com/example",
                       url="https://github.com/example", confidence="unverified", fetched_at=now,
                       note="demo", tags=json.dumps(["demo", "profile"]), starred=True))
        session.add(_f(c1.id, source="username", category="profile", label="Reddit", value="https://www.reddit.com/user/example/",
                       url="https://www.reddit.com/user/example/", confidence="unverified", fetched_at=now, tags=json.dumps(["demo"])))

        # --- Case 2: domain -------------------------------------------------
        c2 = Case(title="Demo: domain example.com", query="example.com", selector_type="domain",
                  notes="Seeded demo. example.com is IANA's reserved example domain.",
                  modules_used=json.dumps(["domain"]))
        session.add(c2); session.flush()
        session.add(_f(c2.id, source="domain", category="dns", label="A", value="93.184.216.34", confidence="verified", fetched_at=now))
        session.add(_f(c2.id, source="domain", category="dns", label="NS", value="a.iana-servers.net", confidence="verified", fetched_at=now))
        session.add(_f(c2.id, source="domain", category="rdap", label="event: registration", value="1995-08-14T04:00:00Z",
                       confidence="verified", fetched_at=now, starred=True, tags=json.dumps(["rdap"])))
        session.add(_f(c2.id, source="domain", category="wayback", label="first snapshot", value="19980206121500",
                       url="https://web.archive.org/web/19980206121500/example.com", confidence="verified", fetched_at=now))

        # --- Case 3: email --------------------------------------------------
        c3 = Case(title="Demo: email", query="someone@example.com", selector_type="email",
                  notes="Seeded demo. example.com has no real mail.", modules_used=json.dumps(["email"]))
        session.add(c3); session.flush()
        session.add(_f(c3.id, source="email", category="dns", label="MX", value="(no MX records; mail likely rejected)", confidence="verified", fetched_at=now))
        session.add(_f(c3.id, source="email", category="dns", label="DMARC", value="(no DMARC record)", confidence="verified", fetched_at=now))
        session.add(_f(c3.id, source="email", category="breach", label="Have I Been Pwned (manual check)",
                       value="no keyless API; check manually — status unverified", url="https://haveibeenpwned.com/", confidence="unverified", fetched_at=now))

        session.commit()

    print("seeded 3 demo cases")


if __name__ == "__main__":
    seed()
