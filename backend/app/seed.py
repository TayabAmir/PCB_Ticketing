"""Dev/demo seed: Lahore reference stadium, fictional Riverbend Oval, staff accounts and fixtures.
Capacities, prices and matches are SAMPLE DATA until PCB supplies the real figures.
Run:  python -m app.seed           (idempotent)
      python -m app.seed --reset   (wipe sales and matches, then load fresh sample data; demo use)"""
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import bindparam, select, text

from .config import settings
from .db import Base, SessionLocal
from .models import (Event, EventDay, Gate, GateAssignment, Role, TicketCategory,
                     User, Venue)
from .security import hash_password
from .venues import create_from_profile, profiles


def seed_password():
    if settings.demo_seed_password:
        return settings.demo_seed_password
    if settings.env == "production":
        raise RuntimeError("Set DEMO_SEED_PASSWORD before seeding a hosted prototype")
    return "password123"  # local fixtures


def user(db, email, role, name):
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        u = User(email=email, password_hash=hash_password(seed_password()), role=role, full_name=name)
        db.add(u)
    return u


DEMO_USERS = ("admin@example.com", "gate10@example.com", "fan@example.com")


def reset_data(db):
    """Remove all sales, matches and venues but keep the three demo logins, so signed-in sessions stay valid."""
    for t in reversed(Base.metadata.sorted_tables):
        if t.name != "users":
            db.execute(t.delete())
    db.execute(text("DELETE FROM users WHERE email NOT IN :keep").bindparams(bindparam("keep", expanding=True)),
               {"keep": list(DEMO_USERS)})


def add_inventory(db, event, venue, profile):
    enclosures = {e.code: e for e in venue.enclosures}
    for day in event.days:
        for stand in profile.enclosures:
            enc = enclosures[stand.code]
            db.add(TicketCategory(event_day_id=day.id, enclosure_id=enc.id, capacity=enc.capacity,
                                  category_name=profile.categories[stand.category].label, price_pkr=stand.price_pkr))


def seed_second_venue(db):
    profile = profiles()["riverbend-demo"]
    if db.scalar(select(Venue.id).where(Venue.profile_slug == profile.slug)):
        return
    venue = create_from_profile(db, profile)
    now = datetime.now(timezone.utc)
    event = Event(venue_id=venue.id, name="Riverbend exhibition match", published=True,
                  sale_opens_at=now - timedelta(days=1), days=[EventDay(starts_at=now + timedelta(days=14))])
    db.add(event)
    db.flush()
    add_inventory(db, event, venue, profile)


def load_sample(db):
    """Create the venue, gates, sample matches and demo logins. Returns the India match (the demo showpiece; Gate 10 staff are assigned to it)."""
    profile = profiles()["gaddafi-lahore"]
    v = create_from_profile(db, profile)
    gates = {g.number: g for g in db.scalars(select(Gate).where(Gate.venue_id == v.id))}
    now = datetime.now(timezone.utc).replace(hour=10, minute=0, second=0, microsecond=0)

    def match(name, start_days, n_days, id_match, home, away, fmt, number=None, category="men", opens_days=-9, series=None):
        ev = Event(venue_id=v.id, name=name, published=True, requires_cnic=id_match,
                   sale_opens_at=None if opens_days is None else now + timedelta(days=opens_days),
                   home_team=home, away_team=away, match_format=fmt, match_number=number, category=category, series=series)
        ev.days = [EventDay(starts_at=now + timedelta(days=start_days + i)) for i in range(n_days)]
        db.add(ev)
        db.flush()
        add_inventory(db, ev, v, profile)
        return ev

    # Sample fixtures in different states so every screen can be shown (on sale, not open yet, no sale date, women's)
    match("Pakistan v England · 1st Test", 30, 3, True, "pk", "gb-eng", "test", 1, series="England tour of Pakistan")
    match("Pakistan v Australia · T20I", 45, 1, False, "pk", "au", "t20i", series="Australia tour of Pakistan")
    india = match("Pakistan v India · T20I", 10, 1, True, "pk", "in", "t20i", opens_days=3, series="Asia Cup")
    match("Pakistan v South Africa · 2nd ODI", 20, 1, True, "pk", "za", "odi", 2, series="South Africa tour of Pakistan")
    match("Pakistan Women v New Zealand Women · T20I", 25, 1, False, "pk", "nz", "t20i", category="women", series="New Zealand Women tour")
    match("Pakistan v West Indies · 2nd T20I", -12, 1, False, "pk", "wi", "t20i", 2, opens_days=-40, series="West Indies tour of Pakistan")  # finished
    match("Pakistan v Bangladesh · 1st ODI", 0, 1, True, "pk", "bd", "odi", 1, opens_days=-20, series="Bangladesh tour of Pakistan")  # under way today
    match("Pakistan v Sri Lanka · 3rd ODI", 90, 1, True, "pk", "lk", "odi", 3, opens_days=None, series="Sri Lanka tour of Pakistan")  # sale date not set yet
    db.flush()
    user(db, "admin@example.com", Role.pcb_admin, "PCB Admin")
    op = user(db, "gate10@example.com", Role.gate_operator, "Gate 10 Operator")
    user(db, "fan@example.com", Role.customer, "Muhammad Ahmed Khan")
    db.flush()
    db.add(GateAssignment(user_id=op.id, gate_id=gates[10].id, event_day_id=india.days[0].id))
    db.flush()
    from . import demo_data
    demo_data.populate(db, v.id)  # customers, bookings, payments, tickets, scans, refunds (all fake)
    seed_second_venue(db)
    return india


def main():
    reset = "--reset" in sys.argv
    with SessionLocal() as db:
        if reset:
            reset_data(db)
        elif db.scalar(select(Venue).where(Venue.name == "Gaddafi Stadium")):
            seed_second_venue(db)
            db.commit()
            print("Demo venues ready")
            return
        load_sample(db)
        db.commit()
        print("Seeded the PCB prototype accounts.")


if __name__ == "__main__":
    main()
