from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from sqlalchemy import select

from app import services
from app.db import SessionLocal
from app.models import Booking, CnicClaim, TicketCategory, now

from .test_gates import scan, setup_gate
from .test_payments import post_event

CNIC = "35202-1234567-1"


def make_id_match(client, admin_headers):
    ev = client.get("/api/events").json()[0]["id"]
    assert client.put(f"/api/admin/events/{ev}/requires-cnic?value=true", headers=admin_headers).status_code == 200


def user(client, n):
    t = client.post("/api/auth/register", json={"email": f"c{n}@example.com", "password": "password123"}).json()["token"]
    return {"Authorization": f"Bearer {t}"}


def book_id(client, headers, match, cnic=CNIC, name="Muhammad Ahmed Khan", qty=1):
    body = {"items": [{"inventory_id": match["inv"], "quantity": qty}], "buyer_name": name}
    if cnic is not None:
        body["cnic"] = cnic
    return client.post("/api/bookings", json=body, headers=headers)


def test_id_match_requires_valid_cnic_name_and_single_ticket(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    assert book_id(client, customer_headers, match, cnic=None).status_code == 422
    assert book_id(client, customer_headers, match, cnic="123").status_code == 422
    assert book_id(client, customer_headers, match, cnic="0520212345671").status_code == 422
    assert book_id(client, customer_headers, match, name=" ").status_code == 422
    assert book_id(client, customer_headers, match, qty=2).status_code == 422
    assert client.get(f"/api/event-days/{match['day']}/availability").json()[0]["available"] == 5  # nothing held


def test_same_cnic_cannot_book_twice_any_format(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    assert book_id(client, customer_headers, match).status_code == 200
    for n, fmt in enumerate((CNIC, "3520212345671", "35202 1234567 1")):
        r = book_id(client, user(client, 100 + n), match, cnic=fmt)
        assert r.status_code == 409
    assert client.get(f"/api/event-days/{match['day']}/availability").json()[0]["available"] == 4  # failed tries hold nothing


def test_other_cnic_allowed_and_regular_match_unaffected(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    assert book_id(client, customer_headers, match).status_code == 200
    assert book_id(client, user(client, 2), match, cnic="35202-7654321-9").status_code == 200


def test_concurrent_same_cnic_only_one_wins(client, admin_headers, match):
    make_id_match(client, admin_headers)
    hs = [user(client, i) for i in range(6)]
    with ThreadPoolExecutor(6) as ex:
        codes = list(ex.map(lambda h: book_id(client, h, match).status_code, hs))
    assert codes.count(200) == 1 and codes.count(409) == 5
    with SessionLocal() as db:
        assert db.get(TicketCategory, match["inv"]).reserved == 1


def test_cnic_freed_on_cancel_expiry_and_refund(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    bid = book_id(client, customer_headers, match).json()["id"]
    client.post(f"/api/bookings/{bid}/cancel", headers=customer_headers)
    bid2 = book_id(client, customer_headers, match).json()["id"]  # rebook works after cancel
    with SessionLocal() as db:
        b = db.get(Booking, bid2); b.expires_at = now() - timedelta(minutes=1); db.commit()
        services.expire_stale(db)
    bid3 = book_id(client, customer_headers, match)
    assert bid3.status_code == 200  # works after expiry
    from .test_payments import start  # refund path
    pay = client.post(f"/api/bookings/{bid3.json()['id']}/pay", headers=customer_headers).json()
    post_event(client, event_id="p1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=5000)
    assert book_id(client, user(client, 9), match).status_code == 409  # confirmed booking still holds the CNIC
    rid = client.post(f"/api/bookings/{bid3.json()['id']}/refund-request", headers=customer_headers).json()["id"]
    client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers)
    assert book_id(client, user(client, 10), match).status_code == 200  # freed by refund


def test_ticket_shows_name_and_full_cnic_only_for_id_match(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    bid = book_id(client, customer_headers, match).json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers).json()
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=5000)
    t = client.get("/api/tickets", headers=customer_headers).json()[0]
    assert t["holder_name"] == "Muhammad Ahmed Khan" and t["cnic"] == CNIC and t["requires_cnic"]
    assert client.get(f"/api/bookings/{bid}/tickets.pdf", headers=customer_headers).content[:4] == b"%PDF"


def test_regular_match_ticket_has_name_but_no_cnic(client, customer_headers, match):
    r = client.post("/api/bookings", json={"items": [{"inventory_id": match["inv"], "quantity": 1}],
                                           "buyer_name": "Ali Raza", "cnic": CNIC}, headers=customer_headers)
    bid = r.json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers).json()
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=5000)
    t = client.get("/api/tickets", headers=customer_headers).json()[0]
    assert t["holder_name"] == "Ali Raza" and t["cnic"] is None
    with SessionLocal() as db:
        assert db.get(Booking, bid).cnic_encrypted is None  # not collected for regular matches


def test_cnic_not_stored_in_plaintext(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    book_id(client, customer_headers, match)
    with SessionLocal() as db:
        b = db.scalars(select(Booking)).first()
        c = db.scalars(select(CnicClaim)).first()
        assert "3520212345671" not in b.cnic_encrypted and CNIC not in b.cnic_encrypted
        assert "3520212345671" not in c.cnic_hash


def test_gate_shows_holder_name_and_cnic(client, admin_headers, customer_headers, match):
    make_id_match(client, admin_headers)
    bid = book_id(client, customer_headers, match).json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers).json()
    post_event(client, event_id="e1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=5000)
    h, _ = setup_gate(client, admin_headers, match)
    tok = client.get("/api/tickets", headers=customer_headers).json()[0]["qr_token"]
    first = scan(client, h, tok).json()
    assert first["result"] == "admitted" and first["holder_name"] == "Muhammad Ahmed Khan" and first["cnic"] == CNIC
    again = scan(client, h, tok).json()
    assert again["result"] == "duplicate" and again["cnic"] == CNIC
