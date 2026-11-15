import json

from app.config import settings
from app.db import SessionLocal
from app.models import Booking, BookingStatus, PaymentTransaction, TicketCategory
from app.payments.providers import sign

from .test_booking import book


def post_event(client, **d):
    body = json.dumps(d).encode()
    return client.post("/api/webhooks/payments", content=body,
                       headers={"X-Signature": sign(body, settings.webhook_secret)})


def start(client, headers, match, qty=2):
    bid = book(client, headers, match["inv"], qty).json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=headers).json()
    return bid, pay


def test_pay_flow_confirms_booking(client, customer_headers, match):
    bid, pay = start(client, customer_headers, match)
    r = post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    assert r.json()["outcome"] == "confirmed"
    with SessionLocal() as db:
        assert db.get(Booking, bid).status == BookingStatus.confirmed
        inv = db.get(TicketCategory, match["inv"])
        assert (inv.reserved, inv.sold) == (0, 2)


def test_bad_signature_rejected(client, customer_headers, match):
    _, pay = start(client, customer_headers, match)
    body = json.dumps({"event_id": "x", "provider_ref": pay["provider_ref"], "status": "paid"}).encode()
    assert client.post("/api/webhooks/payments", content=body, headers={"X-Signature": "bad"}).status_code == 401


def test_replayed_webhook_processed_once(client, customer_headers, match):
    _, pay = start(client, customer_headers, match)
    kw = dict(event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    assert post_event(client, **kw).json()["outcome"] == "confirmed"
    assert post_event(client, **kw).json()["outcome"] == "duplicate"
    with SessionLocal() as db:
        assert db.get(TicketCategory, match["inv"]).sold == 2


def test_second_event_id_for_same_payment_does_not_double_sell(client, customer_headers, match):
    _, pay = start(client, customer_headers, match)
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    post_event(client, event_id="e2", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    with SessionLocal() as db:
        assert db.get(TicketCategory, match["inv"]).sold == 2


def test_failed_payment_keeps_reservation_until_expiry(client, customer_headers, match):
    bid, pay = start(client, customer_headers, match)
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="failed")
    with SessionLocal() as db:
        assert db.get(PaymentTransaction, pay["payment_id"]).status.value == "failed"
        assert db.get(Booking, bid).status == BookingStatus.pending


def test_pay_is_idempotent(client, customer_headers, match):
    bid, pay = start(client, customer_headers, match)
    again = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers).json()
    assert again["payment_id"] == pay["payment_id"]


def test_paid_after_cancel_flagged_for_reconcile(client, customer_headers, admin_headers, match):
    bid, pay = start(client, customer_headers, match)
    client.post(f"/api/bookings/{bid}/cancel", headers=customer_headers)
    assert post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid",
                      amount_pkr=10000).json()["outcome"] == "paid_unfulfilled"
    rec = client.get("/api/admin/payments/reconcile", headers=admin_headers).json()
    assert [r["booking_id"] for r in rec] == [bid]


def test_amount_mismatch_flagged(client, customer_headers, admin_headers, match):
    _, pay = start(client, customer_headers, match)
    assert post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid",
                      amount_pkr=1).json()["outcome"] == "amount_mismatch"
    assert len(client.get("/api/admin/payments/reconcile", headers=admin_headers).json()) == 1


def test_refund_flow_returns_inventory(client, customer_headers, admin_headers, match):
    bid, pay = start(client, customer_headers, match)
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    rid = client.post(f"/api/bookings/{bid}/refund-request", headers=customer_headers).json()["id"]
    assert client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=customer_headers).status_code == 403
    assert client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers).json()["status"] == "approved"
    assert client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers).status_code == 409
    with SessionLocal() as db:
        assert db.get(Booking, bid).status == BookingStatus.refunded
        assert db.get(TicketCategory, match["inv"]).sold == 0


def test_cannot_refund_unpaid_booking(client, customer_headers, match):
    bid, _ = start(client, customer_headers, match)
    assert client.post(f"/api/bookings/{bid}/refund-request", headers=customer_headers).status_code == 409


def test_payment_methods_listed_and_switchable(client, monkeypatch):
    assert [m["code"] for m in client.get("/api/payment-methods").json()] == ["card", "jazzcash", "easypaisa", "raast"]
    monkeypatch.setattr(settings, "payment_methods", "jazzcash,card,bogus")
    assert [m["code"] for m in client.get("/api/payment-methods").json()] == ["jazzcash", "card"]


def test_pay_with_method_and_switch(client, customer_headers, match, monkeypatch):
    bid = book(client, customer_headers, match["inv"], 2).json()["id"]
    a = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers, json={"method": "jazzcash"}).json()
    assert a["method"] == "jazzcash" and a["checkout_url"].endswith("?m=jazzcash")
    same = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers, json={"method": "jazzcash"}).json()
    assert same["provider_ref"] == a["provider_ref"]  # double click reuses the attempt
    b = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers, json={"method": "card"}).json()
    assert b["provider_ref"] != a["provider_ref"] and b["method"] == "card"
    assert client.post(f"/api/bookings/{bid}/pay", headers=customer_headers, json={"method": "bitcoin"}).status_code == 422
    # money paid on the replaced attempt must still confirm the booking (the fan was charged)
    assert post_event(client, event_id="old", provider_ref=a["provider_ref"], status="paid", amount_pkr=10000).json()["outcome"] == "confirmed"
    assert post_event(client, event_id="new", provider_ref=b["provider_ref"], status="paid", amount_pkr=10000).json()["outcome"] != "confirmed"  # second payment is not double-booked


def test_booking_detail_has_order_summary(client, customer_headers, match):
    bid = book(client, customer_headers, match["inv"], 2).json()["id"]
    d = client.get(f"/api/bookings/{bid}", headers=customer_headers).json()
    assert d["event"]["venue"] == "Gaddafi Stadium" and d["items"][0]["enclosure"]
