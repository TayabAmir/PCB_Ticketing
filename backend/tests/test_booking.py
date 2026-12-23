from concurrent.futures import ThreadPoolExecutor

from app.db import SessionLocal
from app.models import Booking, BookingStatus, TicketCategory, now
from app import services
from datetime import timedelta


def book(client, headers, inv, qty, key=None):
    h = dict(headers)
    if key:
        h["Idempotency-Key"] = key
    return client.post("/api/bookings", json={"items": [{"inventory_id": inv, "quantity": qty}]}, headers=h)


def test_admin_endpoints_forbidden_for_customer(client, customer_headers):
    assert client.post("/api/admin/venues", json={"name": "x"}, headers=customer_headers).status_code == 403


def test_reserve_and_availability(client, customer_headers, match):
    r = book(client, customer_headers, match["inv"], 2)
    assert r.status_code == 200 and r.json()["total_pkr"] == 10000
    av = client.get(f"/api/event-days/{match['day']}/availability").json()
    assert av[0]["available"] == 3


def test_cannot_oversell_sequential(client, customer_headers, match):
    assert book(client, customer_headers, match["inv"], 4).status_code == 200
    assert book(client, customer_headers, match["inv"], 2).status_code == 409  # only 1 left
    assert book(client, customer_headers, match["inv"], 1).status_code == 200
    assert book(client, customer_headers, match["inv"], 1).status_code == 409


def test_per_booking_limit(client, customer_headers, match):
    assert book(client, customer_headers, match["inv"], 7).status_code == 422


def test_idempotent_booking(client, customer_headers, match):
    a = book(client, customer_headers, match["inv"], 2, key="k1").json()
    b = book(client, customer_headers, match["inv"], 2, key="k1").json()
    assert a["id"] == b["id"]
    assert client.get(f"/api/event-days/{match['day']}/availability").json()[0]["available"] == 3


def test_concurrent_no_oversell(client, match):
    # 12 different users race for 5 seats (1 ticket each) -> exactly 5 succeed
    tokens = [client.post("/api/auth/register", json={"email": f"u{i}@example.com", "password": "password123"}).json()["token"]
              for i in range(12)]
    def go(t):
        return book(client, {"Authorization": f"Bearer {t}"}, match["inv"], 1).status_code
    with ThreadPoolExecutor(8) as ex:
        codes = list(ex.map(go, tokens))
    assert codes.count(200) == 5 and codes.count(409) == 7
    with SessionLocal() as db:
        inv = db.get(TicketCategory, match["inv"])
        assert inv.reserved == 5 and inv.sold == 0


def test_expiry_releases_stock(client, customer_headers, match):
    bid = book(client, customer_headers, match["inv"], 3).json()["id"]
    with SessionLocal() as db:
        b = db.get(Booking, bid)
        b.expires_at = now() - timedelta(minutes=1)
        db.commit()
        assert services.expire_stale(db) == 1
        assert services.expire_stale(db) == 0
        assert db.get(TicketCategory, match["inv"]).reserved == 0
    assert client.get(f"/api/event-days/{match['day']}/availability").json()[0]["available"] == 5


def test_confirm_after_expiry_fails(client, customer_headers, match):
    bid = book(client, customer_headers, match["inv"], 1).json()["id"]
    client.post(f"/api/bookings/{bid}/cancel", headers=customer_headers)
    with SessionLocal() as db:
        assert services.confirm(db, db.get(Booking, bid)) is False


def test_unpublished_event_not_bookable(client, admin_headers, customer_headers, match):
    ev = client.get("/api/events").json()[0]["id"]
    client.post(f"/api/admin/events/{ev}/publish?published=false", headers=admin_headers)
    assert book(client, customer_headers, match["inv"], 1).status_code == 409



def test_sale_window_enforced(client, customer_headers, match):
    from app.models import Event
    with SessionLocal() as db:
        ev = db.query(Event).first()
        ev.sale_opens_at = now() + timedelta(days=1)
        db.commit()
    r = book(client, customer_headers, match["inv"], 1)
    assert r.status_code == 409 and "not opened" in r.json()["detail"]
    with SessionLocal() as db:  # no opening date set = not open yet
        db.query(Event).first().sale_opens_at = None
        db.commit()
    assert "not opened" in book(client, customer_headers, match["inv"], 1).json()["detail"]
    with SessionLocal() as db:
        ev = db.query(Event).first()
        ev.sale_opens_at = now() - timedelta(days=2)
        ev.sale_closes_at = now() - timedelta(days=1)
        db.commit()
    assert "closed" in book(client, customer_headers, match["inv"], 1).json()["detail"]
    with SessionLocal() as db:
        ev = db.query(Event).first()
        ev.sale_closes_at = now() + timedelta(days=1)
        db.commit()
    assert book(client, customer_headers, match["inv"], 1).status_code == 200


def test_admin_edit_and_delete_event(client, admin_headers, customer_headers, match):
    ev = client.get("/api/admin/events", headers=admin_headers).json()[0]["id"]
    d = client.get(f"/api/admin/events/{ev}", headers=admin_headers).json()
    day = d["days"][0]
    r = client.patch(f"/api/admin/events/{ev}", headers=admin_headers, json={
        "name": "Renamed", "category": "women", "home_team": "pk", "away_team": "au", "match_format": "t20i", "match_number": 2, "sale_opens_at": "2030-01-01T00:00:00Z",
        "days": [{"id": day["id"], "starts_at": "2030-02-01T10:00:00Z"}, {"starts_at": "2030-02-02T10:00:00Z"}]})
    assert r.status_code == 200
    d = client.get(f"/api/admin/events/{ev}", headers=admin_headers).json()
    assert d["category"] == "women"
    assert client.patch(f"/api/admin/events/{ev}", headers=admin_headers, json={"category": "kids"}).status_code == 422
    assert (d["home_team"], d["away_team"], d["match_format"], d["match_number"]) == ("pk", "au", "t20i", 2)
    assert d["name"] == "Renamed" and len(d["days"]) == 2 and len(d["inventory"]) == 2  # new day cloned stands
    # clear sale opening via explicit null
    client.patch(f"/api/admin/events/{ev}", headers=admin_headers, json={"sale_opens_at": None})
    assert client.get(f"/api/admin/events/{ev}", headers=admin_headers).json()["sale_opens_at"] is None
    client.patch(f"/api/admin/events/{ev}", headers=admin_headers, json={"sale_opens_at": "2020-01-01T00:00:00Z"})
    # bookings block delete and day removal
    assert book(client, customer_headers, match["inv"], 1).status_code == 200
    assert client.delete(f"/api/admin/events/{ev}", headers=admin_headers).status_code == 409
    assert client.patch(f"/api/admin/events/{ev}", headers=admin_headers,
                        json={"days": [{"id": d["days"][1]["id"], "starts_at": "2030-02-02T10:00:00Z"}]}).status_code == 409


def test_delete_event_without_bookings(client, admin_headers, match):
    ev = client.get("/api/admin/events", headers=admin_headers).json()[0]["id"]
    assert client.delete(f"/api/admin/events/{ev}", headers=admin_headers).status_code == 200
    assert client.get("/api/admin/events", headers=admin_headers).json() == []


def test_site_info_and_event_venue(client, match):
    s = client.get("/api/site").json()
    assert s["venue"] == "Gaddafi Stadium" and s["reservation_minutes"] == 10 and s["max_tickets_per_booking"] == 6
    ev = client.get("/api/events").json()[0]
    assert ev["venue"] == "Gaddafi Stadium" and ev["city"] == "Lahore"


def test_demo_mode_reset_and_site_flag(client, admin_headers, monkeypatch):
    from app.config import settings
    assert client.get("/api/site").json()["demo_mode"] is False
    assert client.post("/api/admin/demo/reset", headers=admin_headers).status_code == 404  # off outside demo mode
    monkeypatch.setattr(settings, "demo_mode", True)
    assert client.get("/api/site").json()["demo_mode"] is True
    r = client.post("/api/admin/demo/reset", headers=admin_headers)
    assert r.status_code == 200
    evs = client.get("/api/events").json()
    assert [e["venue"] for e in evs].count("Gaddafi Stadium") == 8
    assert [e["venue"] for e in evs].count("Riverbend Oval") == 1
    assert {e["category"] for e in evs} == {"men", "women"}
    assert any(e["sale_opens_at"] is None for e in evs)  # a match with no sale date yet
    assert client.post("/api/auth/login", json={"email": "fan@example.com", "password": "password123"}).status_code == 200


def test_demo_sale_in_a_minute(client, admin_headers, monkeypatch):
    from app.config import settings
    assert client.post("/api/admin/demo/sale-in-a-minute", headers=admin_headers).status_code == 404
    monkeypatch.setattr(settings, "demo_mode", True)
    client.post("/api/admin/demo/reset", headers=admin_headers)
    r = client.post("/api/admin/demo/sale-in-a-minute", headers=admin_headers).json()
    assert "India" in r["name"]
    ev = next(e for e in client.get("/api/events").json() if e["id"] == r["event_id"])
    assert ev["sale_opens_at"] is not None
    assert client.post("/api/admin/demo/sale-in-a-minute", headers=admin_headers).status_code == 200  # other not-open match


def test_demo_reset_fills_every_screen_and_crowd_helper(client, admin_headers, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "demo_mode", True)
    assert client.post("/api/admin/demo/reset", headers=admin_headers).status_code == 200
    pays = client.get("/api/admin/payments?limit=5", headers=admin_headers).json()
    assert pays["by_status"]["paid"] > 1000 and pays["by_status"]["initiated"] >= 1 and pays["by_status"]["failed"] >= 1
    assert {i["method"] for i in pays["items"]} <= {"card", "jazzcash", "easypaisa", "raast", None}
    refunds = client.get("/api/admin/refunds", headers=admin_headers).json()
    assert {r["status"] for r in refunds} == {"requested", "approved", "rejected"}
    evs = client.get("/api/admin/events", headers=admin_headers).json()
    ongoing = next(e for e in evs if "Bangladesh" in e["name"])
    live = client.get(f"/api/admin/live?event_day_id={ongoing['days'][0]['id']}", headers=admin_headers).json()
    assert live["inside"] > 100 and live["gates_online"] > 0
    before = live["inside"]
    assert client.post("/api/admin/demo/crowd-entering", headers=admin_headers).json()["admitted"] > 0
    after = client.get(f"/api/admin/live?event_day_id={ongoing['days'][0]['id']}", headers=admin_headers).json()
    assert after["inside"] > before and after["entry_per_min"] > 0
