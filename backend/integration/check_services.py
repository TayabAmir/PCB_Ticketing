"""Exercise the private PCB preview with fake data. Run using python -m integration.check_services."""
import secrets
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import select
from app.config import settings
from app.db import SessionLocal
from app.models import Booking, User
from app.projections import headers, url

BASE = "http://preview:8080/api"
LABEL = uuid.uuid4().hex[:10]
PASSWORD = secrets.token_urlsafe(18)


def request(method, path, token=None, data=None, **kw):
    auth = {"Authorization": "Bearer " + token} if token else {}
    return httpx.request(method, BASE + path, headers=auth, json=data, timeout=15, **kw)


def call(method, path, token=None, data=None):
    response = request(method, path, token, data)
    response.raise_for_status()
    return response.json()


def login(email, password):
    return call("POST", "/auth/login", data={"email": email, "password": password})["token"]


def eventually(check):
    for _ in range(120):
        if check():
            return
        time.sleep(1)
    raise AssertionError("Timed out waiting for the durable consumer")


def main():
    admin = login("admin@example.com", settings.demo_seed_password)
    email = f"preview-{LABEL}@example.com"
    fan = call("POST", "/auth/register", data={"email": email, "password": PASSWORD})["token"]
    with SessionLocal() as db:
        user_id = db.scalar(select(User.id).where(User.email == email))
    other = login("fan@example.com", settings.demo_seed_password)
    # Use the seeded venue. The test creates its own stand and fixture, then withdraws it.
    venue = call("GET", "/admin/venues", admin)[0]["id"]
    stand = call("POST", f"/admin/venues/{venue}/enclosures", admin,
                 {"name": "Preview " + LABEL, "code": LABEL, "capacity": 12})["id"]
    now = datetime.now(timezone.utc)
    event = call("POST", "/admin/events", admin, {"name": "Release test " + LABEL, "venue_id": venue,
                 "sale_opens_at": (now - timedelta(hours=1)).isoformat(),
                 "day_starts_at": [(now + timedelta(hours=1)).isoformat()]})
    eid, day = event["id"], event["day_ids"][0]
    inv = call("POST", "/admin/inventory", admin, {"event_day_id": day, "enclosure_id": stand,
               "price_pkr": 1500, "capacity": 12})["id"]
    def private(kind, path):
        return httpx.get(url(kind) + path, headers=headers(), timeout=5)
    def history():
        return private("booking", f"/users/{user_id}/bookings").json()
    try:
        call("POST", f"/admin/events/{eid}/publish", admin)
        eventually(lambda: private("event", "/events/" + eid).status_code == 200)
        eventually(lambda: private("day", "/days/" + day).json()[0]["available"] == 12
                   if private("day", "/days/" + day).is_success else False)
        block = call("GET", f"/event-days/{day}/stands/{LABEL}/seats")["blocks"][0]
        seats = [f"{block['code']}-{block['rows'][0]['label']}-{n}" for n in (1, 2)]
        body = {"items": [{"inventory_id": inv, "quantity": 2, "seats": seats}]}
        with ThreadPoolExecutor(2) as pool:
            answers = list(pool.map(lambda who: request("POST", "/bookings", who, body), [fan, fan]))
        assert sorted(r.status_code for r in answers) == [200, 409], [r.status_code for r in answers]
        bid = next(r.json()["id"] for r in answers if r.is_success)
        assert request("GET", "/bookings/" + bid, other).status_code == 404
        pay = call("POST", "/bookings/" + bid + "/pay", fan)
        call("POST", "/dev/mock-pay/" + pay["provider_ref"])
        eventually(lambda: any(b["id"] == bid and b["status"] == "confirmed" for b in history()))
        actual = next(b for b in call("GET", "/bookings", fan) if b["id"] == bid)
        assert actual["total_pkr"] == 3000 and set(actual["seats"]) == set(seats)
        assert all(b["id"] != bid for b in call("GET", "/bookings", other))
        pdf = request("GET", "/bookings/" + bid + "/tickets.pdf", fan)
        assert pdf.is_success and pdf.content.startswith(b"%PDF")
        gate = call("POST", "/admin/gates", admin, {"venue_id": venue, "name": "Preview " + LABEL})["id"]
        op_email = f"gate-{LABEL}@example.com"
        operator = call("POST", "/admin/operators", admin, {"email": op_email, "password": PASSWORD})["id"]
        call("PUT", "/admin/gate-assignments", admin, {"gate_id": gate, "user_id": operator, "event_day_id": day})
        op_token = login(op_email, PASSWORD)
        qr = call("GET", "/tickets", fan)[0]["qr_token"]
        assert call("POST", "/gate/scan", op_token, {"token": qr})["result"] == "admitted"
        assert call("POST", "/gate/scan", op_token, {"token": qr})["result"] == "duplicate"
        one_seat = {"items": [{"inventory_id": inv, "quantity": 1}]}
        refund_bid = call("POST", "/bookings", fan, one_seat)["id"]
        payment = call("POST", f"/bookings/{refund_bid}/pay", fan)
        call("POST", "/dev/mock-pay/" + payment["provider_ref"])
        refund = call("POST", f"/bookings/{refund_bid}/refund-request", fan)
        call("POST", f"/admin/refunds/{refund['id']}/decision?approve=true", admin)
        eventually(lambda: any(b["id"] == refund_bid and b["status"] == "refunded" for b in history()))
        expired_bid = call("POST", "/bookings", fan, one_seat)["id"]
        # Shorten only our fixture's hold and let the real Celery scheduler release it.
        with SessionLocal.begin() as db:
            db.get(Booking, expired_bid).expires_at = now - timedelta(seconds=1)
        eventually(lambda: any(b["id"] == expired_bid and b["status"] == "expired" for b in history()))
        eventually(lambda: private("day", "/days/" + day).json()[0]["available"] == 10)
        # A private test entity verifies duplicate and reversed delivery without touching fan data.
        sample = dict(kind="event", id="probe-" + LABEL, owner="", created="", value=None)
        for version, value in [(2, None), (2, None), (1, {"name": "obsolete"})]:
            result = httpx.post(url("event") + "/changes", headers=headers(), json={**sample,"version":version,"value":value})
            result.raise_for_status()
        assert private("event", "/events/" + sample["id"]).status_code == 404
    finally:
        call("POST", f"/admin/events/{eid}/publish?published=false", admin)
    eventually(lambda: private("event", "/events/" + eid).status_code == 404)
    print("Passed catalog, availability, concurrent seats, ownership, payment, order history, PDF, gate, refund, scheduled expiry and event replay.")


if __name__ == "__main__":
    main()
