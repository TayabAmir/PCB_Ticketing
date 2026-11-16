from concurrent.futures import ThreadPoolExecutor

from app import seating

from .test_payments import post_event, start


def stand(client, admin_headers, capacity=600):
    """A published match with one 600-seat stand (two blocks), code 'east'."""
    v = client.post("/api/admin/venues", json={"name": "Gaddafi Stadium", "city": "Lahore"}, headers=admin_headers).json()["id"]
    enc = client.post(f"/api/admin/venues/{v}/enclosures", json={"name": "East", "capacity": capacity, "code": "east"},
                      headers=admin_headers).json()["id"]
    ev = client.post("/api/admin/events", json={"venue_id": v, "name": "PAK v AUS", "day_starts_at": ["2027-03-01T10:00:00Z"],
                     "sale_opens_at": "2020-01-01T00:00:00Z"}, headers=admin_headers).json()
    inv = client.post("/api/admin/inventory", json={"event_day_id": ev["day_ids"][0], "enclosure_id": enc,
                      "price_pkr": 2000, "capacity": capacity}, headers=admin_headers).json()["id"]
    client.post(f"/api/admin/events/{ev['id']}/publish", headers=admin_headers)
    return {"inv": inv, "day": ev["day_ids"][0]}


def book_seats(client, headers, inv, seats):
    return client.post("/api/bookings", json={"items": [{"inventory_id": inv, "quantity": len(seats), "seats": seats}]},
                       headers=headers)


def taken(client, s):
    m = client.get(f"/api/event-days/{s['day']}/stands/east/seats").json()
    return {f"{b['code']}-{x}" for b in m["blocks"] for x in b["taken"]}


def test_layout_matches_capacity():
    for cap in (5, 300, 400, 800, 1500, 3000):
        seats = seating.all_seats(cap)
        assert len(seats) == cap == len(set(seats))
        assert all(cnt <= 40 for *_, rows in seating.layout(cap) for _, cnt in rows)


def test_seat_map_and_chosen_seats(client, customer_headers, admin_headers):
    s = stand(client, admin_headers)
    m = client.get(f"/api/event-days/{s['day']}/stands/east/seats").json()
    assert [b["code"] for b in m["blocks"]] == ["A1", "A2"] and m["available"] == 600
    r = book_seats(client, customer_headers, s["inv"], ["A1-C-4", "A1-C-5"])
    assert r.status_code == 200 and r.json()["seats"] == ["A1-C-4", "A1-C-5"]
    assert taken(client, s) == {"A1-C-4", "A1-C-5"}


def test_seat_cannot_be_held_twice(client, customer_headers, admin_headers):
    s = stand(client, admin_headers)
    assert book_seats(client, customer_headers, s["inv"], ["A1-A-1"]).status_code == 200
    r = book_seats(client, customer_headers, s["inv"], ["A1-A-2", "A1-A-1"])
    assert r.status_code == 409 and "Row A" in r.json()["detail"]
    assert taken(client, s) == {"A1-A-1"}  # the failed booking held nothing


def test_bad_seat_requests(client, customer_headers, admin_headers):
    s = stand(client, admin_headers)
    assert book_seats(client, customer_headers, s["inv"], ["Z9-A-1"]).status_code == 422
    assert book_seats(client, customer_headers, s["inv"], ["A1-A-1", "A1-A-1"]).status_code == 422
    r = client.post("/api/bookings", json={"items": [{"inventory_id": s["inv"], "quantity": 2, "seats": ["A1-A-1"]}]},
                    headers=customer_headers)
    assert r.status_code == 422


def test_cancel_frees_seats(client, customer_headers, admin_headers):
    s = stand(client, admin_headers)
    bid = book_seats(client, customer_headers, s["inv"], ["A2-B-7"]).json()["id"]
    client.post(f"/api/bookings/{bid}/cancel", headers=customer_headers)
    assert taken(client, s) == set()
    assert book_seats(client, customer_headers, s["inv"], ["A2-B-7"]).status_code == 200


def test_paid_tickets_carry_their_seats(client, customer_headers, admin_headers):
    s = stand(client, admin_headers)
    bid = book_seats(client, customer_headers, s["inv"], ["A1-D-9", "A1-D-10"]).json()["id"]
    pay = client.post(f"/api/bookings/{bid}/pay", headers=customer_headers).json()
    post_event(client, event_id="s1", provider_ref=pay["provider_ref"], status="paid", amount_pkr=4000)
    ts = client.get("/api/tickets", headers=customer_headers).json()
    assert sorted(t["seat"] for t in ts) == ["A1-D-10", "A1-D-9"]
    assert {t["seat_label"] for t in ts} == {"Block A1 · Row D · Seat 9", "Block A1 · Row D · Seat 10"}


def test_booking_without_seats_gets_seats_side_by_side(client, customer_headers, match):
    bid, pay = start(client, customer_headers, match, 3)
    post_event(client, event_id="s2", provider_ref=pay["provider_ref"], status="paid", amount_pkr=15000)
    seats = [t["seat"] for t in client.get("/api/tickets", headers=customer_headers).json()]
    assert len(set(seats)) == 3 and all(seats)


def test_race_for_one_seat_has_one_winner(client, admin_headers):
    s = stand(client, admin_headers)
    tokens = [client.post("/api/auth/register", json={"email": f"r{i}@example.com", "password": "password123"}).json()["token"]
              for i in range(10)]
    with ThreadPoolExecutor(8) as ex:
        codes = list(ex.map(lambda t: book_seats(client, {"Authorization": f"Bearer {t}"}, s["inv"], ["A1-A-5"]).status_code, tokens))
    assert codes.count(200) == 1 and codes.count(409) == 9
    assert taken(client, s) == {"A1-A-5"}
