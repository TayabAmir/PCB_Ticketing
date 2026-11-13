import base64
from datetime import timedelta

from app import notifications
from app.config import settings
from app.db import SessionLocal
from app.models import Booking, BookingStatus, TicketCategory, now
from app.tasks import expire_stale_bookings, send_email_task

from .test_booking import book


def test_expiry_task_releases_and_notifies(client, customer_headers, match):
    bid = book(client, customer_headers, match["inv"], 4).json()["id"]
    fresh = book(client, customer_headers, match["inv"], 1).json()["id"]
    with SessionLocal() as db:
        db.get(Booking, bid).expires_at = now() - timedelta(seconds=1)
        db.commit()
    assert expire_stale_bookings() == 1
    assert expire_stale_bookings() == 0  # idempotent
    with SessionLocal() as db:
        assert db.get(Booking, bid).status == BookingStatus.expired
        assert db.get(Booking, fresh).status == BookingStatus.pending  # untouched
        assert db.get(TicketCategory, match["inv"]).reserved == 1
    assert notifications.outbox[-1]["subject"] == "Booking expired"


def test_email_task_decodes_attachments():
    send_email_task("a@example.com", "s", "b", [["t.pdf", base64.b64encode(b"%PDF").decode(), "pdf"]])
    assert notifications.outbox[-1]["attachments"] == ["t.pdf"]


def test_async_enqueue_failure_falls_back_to_inline(monkeypatch):
    monkeypatch.setattr(settings, "email_async", True)
    monkeypatch.setattr(send_email_task, "apply_async", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("broker down")))
    notifications.safe_send("a@example.com", "hello", "x")
    assert notifications.outbox[-1]["subject"] == "hello"
