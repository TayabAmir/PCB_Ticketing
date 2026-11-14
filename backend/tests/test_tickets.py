from app import notifications, qr, services
from app.db import SessionLocal
from app.models import Booking, Ticket, TicketStatus, now
from datetime import timedelta

from .test_booking import book
from .test_payments import post_event, start


def paid(client, headers, match, qty=3, eid="e1"):
    bid, pay = start(client, headers, match, qty)
    post_event(client, event_id=eid, provider_ref=pay["provider_ref"], status="paid", amount_pkr=5000 * qty)
    return bid


def test_one_unique_ticket_per_admission(client, customer_headers, match):
    paid(client, customer_headers, match, 3)
    ts = client.get("/api/tickets", headers=customer_headers).json()
    assert len(ts) == 3 and len({t["id"] for t in ts}) == 3
    assert {t["enclosure"] for t in ts} == {"Premium"} and ts[0]["venue"] == "Gaddafi Stadium"
    assert all(qr.verify_token(t["qr_token"]) == t["id"] for t in ts)


def test_replay_does_not_duplicate_tickets(client, customer_headers, match):
    bid, pay = start(client, customer_headers, match, 2)
    for eid in ("e1", "e2"):
        post_event(client, event_id=eid, provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    assert len(client.get("/api/tickets", headers=customer_headers).json()) == 2


def test_no_tickets_before_payment(client, customer_headers, match):
    book(client, customer_headers, match["inv"], 2)
    assert client.get("/api/tickets", headers=customer_headers).json() == []


def test_tampered_or_forged_qr_rejected(client, customer_headers, match):
    paid(client, customer_headers, match, 1)
    t = client.get("/api/tickets", headers=customer_headers).json()[0]
    tid, sig = t["qr_token"].split(".")
    assert qr.verify_token(f"{tid}.{'A' * 22}") is None
    assert qr.verify_token("other-id." + sig) is None
    assert qr.verify_token("garbage") is None and qr.verify_token("") is None


def test_qr_png_and_pdf_downloads(client, customer_headers, match):
    bid = paid(client, customer_headers, match, 2)
    tid = client.get("/api/tickets", headers=customer_headers).json()[0]["id"]
    r = client.get(f"/api/tickets/{tid}/qr.png", headers=customer_headers)
    assert r.content[:8] == b"\x89PNG\r\n\x1a\n"
    r = client.get(f"/api/bookings/{bid}/tickets.pdf", headers=customer_headers)
    assert r.content[:4] == b"%PDF"


def test_cannot_access_other_users_ticket(client, customer_headers, match):
    paid(client, customer_headers, match, 1)
    tid = client.get("/api/tickets", headers=customer_headers).json()[0]["id"]
    t2 = client.post("/api/auth/register", json={"email": "o@example.com", "password": "password123"}).json()["token"]
    h2 = {"Authorization": f"Bearer {t2}"}
    assert client.get(f"/api/tickets/{tid}/qr.png", headers=h2).status_code == 404
    assert client.get("/api/tickets", headers=h2).json() == []


def test_refund_voids_tickets(client, customer_headers, admin_headers, match):
    bid = paid(client, customer_headers, match, 2)
    rid = client.post(f"/api/bookings/{bid}/refund-request", headers=customer_headers).json()["id"]
    client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers)
    assert {t["status"] for t in client.get("/api/tickets", headers=customer_headers).json()} == {"void"}


def test_refund_blocked_when_ticket_redeemed(client, customer_headers, admin_headers, match):
    bid = paid(client, customer_headers, match, 1)
    rid = client.post(f"/api/bookings/{bid}/refund-request", headers=customer_headers).json()["id"]
    with SessionLocal() as db:
        t = db.query(Ticket).first(); t.status = TicketStatus.redeemed; db.commit()
    assert client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers).status_code == 409


def test_emails_sent(client, customer_headers, match):
    paid(client, customer_headers, match, 1)
    assert [m["subject"] for m in notifications.outbox] == ["Your PCB tickets are confirmed"]
    assert notifications.outbox[0]["attachments"] == ["Tickets - PAK v IND.pdf"]
    bid, pay = start(client, customer_headers, match, 1)
    post_event(client, event_id="f1", provider_ref=pay["provider_ref"], status="failed")
    assert notifications.outbox[-1]["subject"] == "Payment failed"
    with SessionLocal() as db:
        b = db.get(Booking, bid); b.expires_at = now() - timedelta(minutes=1); db.commit()
        services.expire_stale(db)
    assert notifications.outbox[-1]["subject"] == "Booking expired"


def test_pdf_named_after_buyer_and_has_one_page_per_ticket(client, customer_headers, match):
    bid = paid(client, customer_headers, match, 2)
    r = client.get(f"/api/bookings/{bid}/tickets.pdf", headers=customer_headers)
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
    assert r.content.count(b"/Type /Page\n") + r.content.count(b"/Type /Page ") >= 2
    cd = r.headers["content-disposition"]
    assert "attachment" in cd and "PAK v IND" in cd and ".pdf" in cd
