from datetime import timedelta

from app.db import SessionLocal
from app.models import Gate, now
from sqlalchemy import select

from .test_gates import scan, setup_gate
from .test_tickets import paid


def test_availability_includes_stand_metadata(client, customer_headers, admin_headers, match):
    r = client.get(f"/api/event-days/{match['day']}/availability").json()[0]
    assert r["stand_name"] == "Premium" and "stand_code" in r and r["capacity"] == 5 and "gate_number" in r


def test_event_detail_and_admin_listings(client, customer_headers, admin_headers, match):
    ev = client.get("/api/events").json()[0]
    d = client.get(f"/api/events/{ev['id']}").json()
    assert d["venue"] == "Gaddafi Stadium" and len(d["days"]) == 1 and d["requires_cnic"] is False
    assert client.get("/api/events/nope").status_code == 404
    assert client.get("/api/admin/events", headers=admin_headers).json()[0]["name"] == "PAK v IND"
    assert client.get("/api/admin/venues", headers=admin_headers).json()[0]["enclosures"][0]["name"] == "Premium"
    assert client.get("/api/admin/events", headers=customer_headers).status_code == 403


def test_get_booking_owner_only(client, customer_headers, match):
    from .test_booking import book
    bid = book(client, customer_headers, match["inv"], 1).json()["id"]
    assert client.get(f"/api/bookings/{bid}", headers=customer_headers).json()["id"] == bid
    t2 = client.post("/api/auth/register", json={"email": "z@example.com", "password": "password123"}).json()["token"]
    assert client.get(f"/api/bookings/{bid}", headers={"Authorization": f"Bearer {t2}"}).status_code == 404


def test_live_feed(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 3)
    h, gate = setup_gate(client, admin_headers, match)
    toks = [t["qr_token"] for t in client.get("/api/tickets", headers=customer_headers).json()]
    live0 = client.get(f"/api/admin/live?event_day_id={match['day']}", headers=admin_headers).json()
    assert live0["inside"] == 0 and live0["gates_online"] == 0 and live0["gates_staffed"] == 1
    scan(client, h, toks[0]); scan(client, h, toks[0]); scan(client, h, "junk"); scan(client, h, toks[1])
    assert client.get("/api/gate/me", headers=h).json()["entered"] == 2  # also acts as heartbeat
    live = client.get(f"/api/admin/live?event_day_id={match['day']}", headers=admin_headers).json()
    assert live["valid_tickets"] == 3 and live["inside"] == 2 and live["entry_per_min"] == 0.4
    assert live["rejected"] == 2 and live["rejected_by_type"] == {"duplicate": 1, "invalid": 1}
    assert live["gates_online"] == 1
    assert [g for g in live["gates"] if g["id"] == gate][0]["entered"] == 2
    assert live["recent"][0]["result"] == "admitted" and len(live["recent"]) == 4
    assert client.get(f"/api/admin/live?event_day_id={match['day']}", headers=h).status_code == 403
    with SessionLocal() as db:  # heartbeat older than 60s => offline
        g = db.scalars(select(Gate)).first(); g.last_seen_at = now() - timedelta(minutes=5); db.commit()
    assert client.get(f"/api/admin/live?event_day_id={match['day']}", headers=admin_headers).json()["gates_online"] == 0


def test_ping(client, admin_headers, match):
    h, gate = setup_gate(client, admin_headers, match)
    assert client.post("/api/gate/ping", headers=h).json() == {"ok": True}


def test_inventory_patch(client, admin_headers, customer_headers, match):
    from .test_booking import book
    book(client, customer_headers, match["inv"], 2)
    url = f"/api/admin/inventory/{match['inv']}"
    assert client.patch(url, json={"price_pkr": 6000}, headers=admin_headers).json()["price_pkr"] == 6000
    assert client.patch(url, json={"capacity": 1}, headers=admin_headers).status_code == 422   # below held
    assert client.patch(url, json={"capacity": 9}, headers=admin_headers).status_code == 422   # above stand
    assert client.patch(url, json={"capacity": 3}, headers=admin_headers).json()["capacity"] == 3
    assert client.patch(url, json={"price_pkr": 1}, headers=customer_headers).status_code == 403
    assert book(client, customer_headers, match["inv"], 2).status_code == 409  # only 1 left now


def test_mock_pay_flow(client, customer_headers, match):
    from .test_booking import book
    bid = book(client, customer_headers, match["inv"], 1).json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers).json()
    r = client.post(f"/api/dev/mock-pay/{pay['provider_ref']}").json()
    assert r["outcome"] == "confirmed"
    assert client.get(f"/api/bookings/{bid}", headers=customer_headers).json()["status"] == "confirmed"
    assert client.post("/api/dev/mock-pay/nope").status_code == 404


def test_gate_and_operator_admin_listing(client, admin_headers, customer_headers, match):
    h, gate = setup_gate(client, admin_headers, match)
    gates = client.get("/api/admin/gates", headers=admin_headers).json()
    assert gates[0]["id"] == gate and gates[0]["online"] is False
    client.post("/api/gate/ping", headers=h)
    assert client.get("/api/admin/gates", headers=admin_headers).json()[0]["online"] is True
    ops = client.get("/api/admin/operators", headers=admin_headers).json()
    assert ops[0]["email"] == "op@example.com" and ops[0]["gate_id"] == gate and ops[0]["event_day_id"] == match["day"]
    assert client.get("/api/admin/gates", headers=customer_headers).status_code == 403
    assert client.delete(f"/api/admin/gate-assignments/{ops[0]['id']}", headers=admin_headers).json() == {"ok": True}
    assert client.get("/api/admin/operators", headers=admin_headers).json()[0]["gate_id"] is None
    assert client.delete(f"/api/admin/gate-assignments/{ops[0]['id']}", headers=admin_headers).status_code == 404
    assert client.post("/api/gate/scan", json={"token": "x"}, headers=h).status_code == 409  # unassigned now
