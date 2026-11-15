from .test_gates import scan, setup_gate, tokens
from .test_payments import post_event, start
from .test_tickets import paid


def other_user(client, n):
    t = client.post("/api/auth/register", json={"email": f"r{n}@example.com", "password": "password123"}).json()["token"]
    return {"Authorization": f"Bearer {t}"}


def test_reports_require_admin(client, customer_headers):
    for path in ("/reports/sales", "/reports/sales-timeline", "/bookings", "/payments", "/tickets", "/audit-logs"):
        assert client.get(f"/api/admin{path}", headers=customer_headers).status_code == 403


def test_sales_report_numbers(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 2)                       # 10,000 sold
    h2 = other_user(client, 1)
    paid(client, h2, match, 1, eid="e2")                           # 5,000 sold
    start(client, other_user(client, 2), match, 1)                 # reserved only, no revenue
    r = client.get("/api/admin/reports/sales", headers=admin_headers).json()
    row = r["rows"][0]
    assert (row["capacity"], row["sold"], row["reserved"], row["available"]) == (5, 3, 1, 1)
    assert row["revenue_pkr"] == 15000 and row["refunded_pkr"] == 0
    assert r["totals"]["revenue_pkr"] == 15000


def test_refund_moves_revenue_to_refunded(client, customer_headers, admin_headers, match):
    bid = paid(client, customer_headers, match, 2)
    rid = client.post(f"/api/bookings/{bid}/refund-request", headers=customer_headers).json()["id"]
    client.post(f"/api/admin/refunds/{rid}/decision?approve=true", headers=admin_headers)
    row = client.get("/api/admin/reports/sales", headers=admin_headers).json()["rows"][0]
    assert (row["sold"], row["revenue_pkr"], row["refunded_pkr"]) == (0, 0, 10000)


def test_timeline(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 2)
    t = client.get("/api/admin/reports/sales-timeline", headers=admin_headers).json()
    assert len(t) == 1 and (t[0]["tickets"], t[0]["revenue_pkr"], t[0]["bookings"]) == (2, 10000, 1)


def test_bookings_filter_and_paging(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 1)
    start(client, other_user(client, 3), match, 1)
    allb = client.get("/api/admin/bookings", headers=admin_headers).json()
    assert allb["total"] == 2
    conf = client.get("/api/admin/bookings?status=confirmed", headers=admin_headers).json()
    assert conf["total"] == 1 and conf["items"][0]["customer"] == "fan@example.com"
    assert client.get("/api/admin/bookings?email=r3", headers=admin_headers).json()["total"] == 1
    assert len(client.get("/api/admin/bookings?limit=1", headers=admin_headers).json()["items"]) == 1


def test_payments_monitor(client, customer_headers, admin_headers, match):
    paid(client, customer_headers, match, 1)
    _, pay = start(client, other_user(client, 4), match, 1)
    post_event(client, event_id="f", provider_ref=pay["provider_ref"], status="failed")
    p = client.get("/api/admin/payments", headers=admin_headers).json()
    assert p["by_status"] == {"paid": 1, "failed": 1}
    assert client.get("/api/admin/payments?status=failed", headers=admin_headers).json()["total"] == 1


def test_ticket_management_void(client, customer_headers, admin_headers, match):
    bid = paid(client, customer_headers, match, 2)
    ts = client.get(f"/api/admin/tickets?booking_id={bid}", headers=admin_headers).json()
    assert ts["total"] == 2
    tid = ts["items"][0]["id"]
    assert client.post(f"/api/admin/tickets/{tid}/void", headers=admin_headers).json()["status"] == "void"
    assert client.post(f"/api/admin/tickets/{tid}/void", headers=admin_headers).status_code == 409
    op, _ = setup_gate(client, admin_headers, match)
    tok = [t["qr_token"] for t in client.get("/api/tickets", headers=customer_headers).json() if t["id"] == tid][0]
    assert scan(client, op, tok).json()["result"] == "void"
    acts = [a["action"] for a in client.get("/api/admin/audit-logs", headers=admin_headers).json()]
    assert "ticket.void" in acts


def test_lists_filter_by_match(client, admin_headers, match, customer_headers):
    from app.config import settings  # noqa: F401
    from .test_booking import book
    book_id = book(client, customer_headers, match["inv"], 2).json()["id"]
    client.post(f"/api/bookings/{book_id}/pay", headers=customer_headers, json={"method": "card"})
    ev = client.get("/api/admin/events", headers=admin_headers).json()[0]["id"]
    for path in ("bookings", "payments", "tickets"):
        assert client.get(f"/api/admin/{path}?event_id={ev}", headers=admin_headers).status_code == 200
    assert client.get(f"/api/admin/bookings?event_id={ev}", headers=admin_headers).json()["total"] == 1
    other = "00000000-0000-0000-0000-000000000000"
    assert client.get(f"/api/admin/bookings?event_id={other}", headers=admin_headers).json()["total"] == 0
    assert client.get(f"/api/admin/payments?event_id={other}", headers=admin_headers).json()["total"] == 0
    assert client.get(f"/api/admin/payments?event_id={ev}", headers=admin_headers).json()["total"] == 1
    assert client.get(f"/api/admin/tickets?event_id={other}", headers=admin_headers).json()["total"] == 0
    assert client.get(f"/api/admin/refunds?event_id={other}", headers=admin_headers).json() == []


def test_timeline_filters_by_match(client, admin_headers, match, customer_headers):
    from .test_booking import book
    from .test_payments import post_event
    bid = book(client, customer_headers, match["inv"], 2).json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers, json={"method": "card"}).json()
    post_event(client, event_id="t1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=10000)
    ev = client.get("/api/admin/events", headers=admin_headers).json()[0]["id"]
    mine = client.get(f"/api/admin/reports/sales-timeline?event_id={ev}", headers=admin_headers).json()
    assert sum(d["tickets"] for d in mine) == 2
    other = client.get("/api/admin/reports/sales-timeline?event_id=00000000-0000-0000-0000-000000000000", headers=admin_headers).json()
    assert other == []
    assert sum(d["tickets"] for d in client.get("/api/admin/reports/sales-timeline", headers=admin_headers).json()) == 2
