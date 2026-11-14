from datetime import timedelta

from app.config import settings
from app.db import SessionLocal
from app.models import EventDay, PaymentStatus, PaymentTransaction, now
from app.payments import providers

from .test_booking import book
from .test_gates import scan, setup_gate, tokens
from .test_payments import post_event, start
from .test_tickets import paid


def test_refund_blocked_by_redeemed_ticket_never_calls_provider(client, customer_headers, admin_headers, match, monkeypatch):
    bid = paid(client, customer_headers, match, 1)
    h, _ = setup_gate(client, admin_headers, match)
    assert scan(client, h, tokens(client, customer_headers)[0]).json()["result"] == "admitted"
    calls = []
    monkeypatch.setattr(providers.MockProvider, "refund", lambda self, ref, amt: calls.append(ref) or True)
    rid = client.post(f"/api/bookings/{bid}/refund-request", headers=customer_headers).json()["id"]
    assert client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers).status_code == 409
    assert calls == []  # no money moved


def test_repeat_paid_event_does_not_downgrade_paid_payment(client, customer_headers, admin_headers, match):
    bid, pay = start(client, customer_headers, match)
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    assert post_event(client, event_id="e2", provider_ref=pay["provider_ref"], status="paid",
                      amount_pkr=10000).json()["outcome"] == "ignored"
    with SessionLocal() as db:
        tx = db.query(PaymentTransaction).first()
        assert tx.status == PaymentStatus.paid
    assert client.get("/api/admin/payments/reconcile", headers=admin_headers).json() == []


def test_unfulfilled_payment_can_be_refunded(client, customer_headers, admin_headers, match):
    bid, pay = start(client, customer_headers, match)
    client.post(f"/api/bookings/{bid}/cancel", headers=customer_headers)
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    pid = client.get("/api/admin/payments/reconcile", headers=admin_headers).json()[0]["id"]
    assert client.post(f"/api/admin/payments/{pid}/refund", headers=customer_headers).status_code == 403
    assert client.post(f"/api/admin/payments/{pid}/refund", headers=admin_headers).json()["status"] == "refunded"
    assert client.post(f"/api/admin/payments/{pid}/refund", headers=admin_headers).status_code == 409
    assert client.get("/api/admin/payments/reconcile", headers=admin_headers).json() == []


def test_past_match_day_not_bookable(client, customer_headers, match):
    with SessionLocal() as db:
        db.get(EventDay, match["day"]).starts_at = now() - timedelta(days=3)
        db.commit()
    r = book(client, customer_headers, match["inv"], 1)
    assert r.status_code == 409 and "already taken place" in r.json()["detail"]


def test_availability_hidden_for_unpublished(client, admin_headers, match):
    assert client.get(f"/api/event-days/{match['day']}/availability").status_code == 200
    ev = client.get("/api/events").json()[0]["id"]
    client.post(f"/api/admin/events/{ev}/publish?published=false", headers=admin_headers)
    assert client.get(f"/api/event-days/{match['day']}/availability").status_code == 404


def test_edit_cannot_replace_all_days_without_keeping_one(client, admin_headers, match):
    ev = client.get("/api/admin/events", headers=admin_headers).json()[0]["id"]
    r = client.patch(f"/api/admin/events/{ev}", headers=admin_headers, json={"days": [{"starts_at": "2030-01-01T10:00:00Z"}]})
    assert r.status_code == 422
    assert len(client.get(f"/api/admin/events/{ev}", headers=admin_headers).json()["inventory"]) == 1


def test_manifest_disabled_by_default_setting(client, customer_headers, admin_headers, match, monkeypatch):
    paid(client, customer_headers, match, 1)
    h, _ = setup_gate(client, admin_headers, match)
    monkeypatch.setattr(settings, "offline_manifest_enabled", False)
    assert client.get("/api/gate/manifest", headers=h).status_code == 404
