from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from app.db import SessionLocal
from app.models import Ticket, TicketStatus

from .test_tickets import paid


def setup_gate(client, admin_headers, match, day=None):
    venue = client.post("/api/admin/venues", json={"name": "V2"}, headers=admin_headers).json()["id"]
    gate = client.post("/api/admin/gates", json={"venue_id": venue, "name": "Gate 1"}, headers=admin_headers).json()["id"]
    op = client.post("/api/admin/operators", json={"email": "op@example.com", "password": "password123"},
                     headers=admin_headers).json()["id"]
    client.put("/api/admin/gate-assignments", json={"user_id": op, "gate_id": gate,
               "event_day_id": day or match["day"]}, headers=admin_headers)
    t = client.post("/api/auth/login", json={"email": "op@example.com", "password": "password123"}).json()["token"]
    return {"Authorization": f"Bearer {t}"}, gate


def tokens(client, headers):
    return [t["qr_token"] for t in client.get("/api/tickets", headers=headers).json()]


def scan(client, h, token):
    return client.post("/api/gate/scan", json={"token": token}, headers=h)


def test_admit_then_duplicate_rejected(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 1)
    h, _ = setup_gate(client, admin_headers, match)
    tok = tokens(client, customer_headers)[0]
    assert scan(client, h, tok).json()["result"] == "admitted"
    r = scan(client, h, tok).json()
    assert r["result"] == "duplicate" and r["first_entry_at"]
    assert client.get("/api/tickets", headers=customer_headers).json()[0]["status"] == "redeemed"


def test_forged_and_unpaid_rejected(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 1)
    h, _ = setup_gate(client, admin_headers, match)
    tid = tokens(client, customer_headers)[0].split(".")[0]
    assert scan(client, h, f"{tid}.{'A' * 22}").json()["result"] == "invalid"
    assert scan(client, h, "junk").json()["result"] == "invalid"


def test_wrong_day_and_void(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 2)
    ev = client.get("/api/events").json()[0]["id"]
    # second match day for the same event
    other = [d for d in client.get("/api/events").json()[0]["days"]]
    assert len(other) == 1
    from app.models import EventDay
    with SessionLocal() as db:
        d2 = EventDay(event_id=ev, starts_at=datetime(2027, 3, 2, tzinfo=timezone.utc)); db.add(d2); db.commit()
        d2id = d2.id
    h, _ = setup_gate(client, admin_headers, match, day=d2id)
    toks = tokens(client, customer_headers)
    assert scan(client, h, toks[0]).json()["result"] == "wrong_day"
    with SessionLocal() as db:
        t = db.get(Ticket, toks[1].split(".")[0]); t.status = TicketStatus.void; db.commit()
    assert scan(client, h, toks[1]).json()["result"] == "void"


def test_role_and_assignment_enforced(client, customer_headers, admin_headers, match):
    assert scan(client, customer_headers, "x").status_code == 403
    client.post("/api/admin/operators", json={"email": "op2@example.com", "password": "password123"}, headers=admin_headers)
    t = client.post("/api/auth/login", json={"email": "op2@example.com", "password": "password123"}).json()["token"]
    assert scan(client, {"Authorization": f"Bearer {t}"}, "x").status_code == 409  # unassigned


def test_concurrent_scans_admit_once(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 1)
    h, _ = setup_gate(client, admin_headers, match)
    tok = tokens(client, customer_headers)[0]
    with ThreadPoolExecutor(8) as ex:
        results = [r.json()["result"] for r in ex.map(lambda _: scan(client, h, tok), range(8))]
    assert results.count("admitted") == 1 and results.count("duplicate") == 7


def test_history_and_attendance(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 3)
    h, gate = setup_gate(client, admin_headers, match)
    toks = tokens(client, customer_headers)
    scan(client, h, toks[0]); scan(client, h, toks[0]); scan(client, h, toks[1])
    hist = client.get("/api/gate/history", headers=h).json()
    assert [r["result"] for r in hist].count("admitted") == 2 and len(hist) == 3
    att = client.get(f"/api/admin/attendance?event_day_id={match['day']}", headers=admin_headers).json()
    assert att["tickets_valid"] == 3 and att["attended"] == 2 and att["per_gate"][0]["gate_id"] == gate


def test_offline_manifest_and_sync(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 2)
    h, _ = setup_gate(client, admin_headers, match)
    m = client.get("/api/gate/manifest", headers=h).json()
    assert len(m["tokens"]) == 2
    online = scan(client, h, m["tokens"][1]).json()  # used at another device meanwhile
    assert online["result"] == "admitted"
    t0 = datetime.now(timezone.utc) - timedelta(minutes=5)
    r = client.post("/api/gate/sync", headers=h, json={"scans": [
        {"token": m["tokens"][0], "scanned_at": t0.isoformat()},
        {"token": m["tokens"][1], "scanned_at": t0.isoformat()}]}).json()["results"]
    assert [x["result"] for x in r] == ["admitted", "duplicate"]
