from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.venues import VenueProfile, profiles
from .test_payments import post_event
from .test_seats import book_seats


def test_reference_profile():
    reference = profiles()["gaddafi-lahore"]
    assert len(reference.enclosures) == 17
    assert {s.gate for s in reference.enclosures if s.gate} == set(range(1, 17))
    assert len(reference.strips) == 16
    assert {s.code for s in reference.enclosures if s.arc.thin} == {"waqar-younis", "wasim-akram"}
    assert all(s.blocks is None for s in reference.enclosures)


@pytest.mark.parametrize(("field", "value"), [
    ("capacity", 0), ("capacity", 13), ("category", "unknown"),
    ("code", "river-end"), ("arc", {"a0": 200, "a1": 250}),
    ("arc", {"a0": 20, "a1": 20}),
    ("blocks", [{"code": "BAD-CODE", "tier": 0, "col": 0, "rows": {"A": 12}}]),
])
def test_invalid_profile(field, value):
    data = profiles()["riverbend-demo"].model_dump()
    data["enclosures"][0][field] = value
    with pytest.raises(ValidationError):
        VenueProfile.model_validate(data)


def published_fixture(client, headers, slug):
    venue = client.post(f"/api/admin/venue-profiles/{slug}", headers=headers).json()["id"]
    details = next(v for v in client.get("/api/admin/venues", headers=headers).json() if v["id"] == venue)
    enc = next(s for s in details["enclosures"] if s["code"] == "main-pavilion")
    now = datetime.now(timezone.utc)
    event = client.post("/api/admin/events", headers=headers, json={
        "venue_id": venue, "name": "Exhibition", "day_starts_at": [(now + timedelta(days=7)).isoformat()],
        "sale_opens_at": (now - timedelta(days=1)).isoformat()
    }).json()
    day = event["day_ids"][0]
    inv = client.post("/api/admin/inventory", headers=headers, json={
        "event_day_id": day, "enclosure_id": enc["id"], "capacity": enc["capacity"], "price_pkr": 750
    }).json()["id"]
    assert client.post(f"/api/admin/events/{event['id']}/publish", headers=headers).is_success
    return venue, enc["id"], event["id"], day, inv


def test_same_stand_and_seat_across_two_venues(client, customer_headers, admin_headers):
    _, enc_a, _, day_a, inv_a = published_fixture(client, admin_headers, "gaddafi-lahore")
    venue_b, _, event_b, day_b, inv_b = published_fixture(client, admin_headers, "riverbend-demo")
    assert client.post("/api/admin/venue-profiles/riverbend-demo", headers=admin_headers).status_code == 409
    assert client.get("/api/site").json()["venue"] is None
    map_b = client.get(f"/api/events/{event_b}/venue-map").json()
    assert map_b["categories"]["club"]["label"] == "Club Terrace"
    assert {s["code"] for s in map_b["segments"]} == {"river-end", "main-pavilion"}

    def seats(day, inv):
        return client.get(f"/api/event-days/{day}/inventory/{inv}/seats")

    assert seats(day_b, inv_a).status_code == 404
    assert client.post("/api/admin/inventory", headers=admin_headers, json={
        "event_day_id": day_b, "enclosure_id": enc_a, "capacity": 2, "price_pkr": 750
    }).status_code == 422
    assert client.post("/api/bookings", headers=customer_headers, json={
        "items": [{"inventory_id": i, "quantity": 1} for i in [inv_a, inv_b]]
    }).status_code == 422
    assert book_seats(client, customer_headers, inv_b, ["A1-A-5"]).status_code == 422
    assert book_seats(client, customer_headers, inv_a, ["A1-A-1"]).is_success
    assert seats(day_b, inv_b).json()["available"] == 12
    booking = book_seats(client, customer_headers, inv_b, ["A1-A-1", "R2-C-4"]).json()
    assert book_seats(client, customer_headers, inv_b, ["R2-C-4"]).status_code == 409
    assert seats(day_a, inv_a).json()["available"] == 399
    blocks = client.get(f"/api/event-days/{day_b}/stands/main-pavilion/seats").json()["blocks"]
    assert blocks[1]["rows"] == [{"label": "C", "seats": 4}]
    assert blocks[1]["taken"] == ["C-4"]

    pay = client.post(f"/api/bookings/{booking['id']}/pay", headers=customer_headers).json()
    assert post_event(client, event_id="riverbend-paid", provider_ref=pay["provider_ref"],
                      status="paid", amount_pkr=1500).json()["outcome"] == "confirmed"
    tickets = client.get("/api/tickets", headers=customer_headers).json()
    assert {(t["venue"], t["seat"]) for t in tickets} == {("Riverbend Oval", seat) for seat in booking["seats"]}

    operator = client.post("/api/admin/operators", headers=admin_headers, json={
        "email": "river@example.com", "password": "password123"}).json()["id"]
    gates = client.get("/api/admin/gates", headers=admin_headers).json()
    gate = next(g for g in gates if g["venue_id"] == venue_b and g["number"] == 1)
    assignment = {"user_id": operator, "gate_id": gate["id"], "event_day_id": day_a}
    assert client.put("/api/admin/gate-assignments", headers=admin_headers, json=assignment).status_code == 422
    assignment["event_day_id"] = day_b
    assert client.put("/api/admin/gate-assignments", headers=admin_headers, json=assignment).is_success


def test_legacy_stand_without_profile_or_code(client, match):
    event = client.get("/api/events").json()[0]
    assert client.get(f"/api/events/{event['id']}/venue-map").json() is None
    seat_map = client.get(f"/api/event-days/{match['day']}/inventory/{match['inv']}/seats").json()
    assert seat_map["stand_code"] == ""
    assert seat_map["blocks"][0]["code"] == "A1"
