"""Dev/demo seed: Gaddafi Stadium (17 stands, 16 gates), staff accounts, two demo matches.
Capacities and prices are PLACEHOLDERS until PCB supplies the real figures.
Run:  python -m app.seed   (idempotent)"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from .db import SessionLocal
from .models import (Enclosure, Event, EventDay, Gate, GateAssignment, Role, TicketCategory,
                     User, Venue)
from .security import hash_password

# code, display name, category, gate number, capacity, price PKR
STANDS = [
    ("main-pavilion", "Main Pavilion", "pavilion", None, 400, 25000),
    ("majid-khan", "Majid Khan", "vvip", 1, 300, 20000), ("waqar-younis", "Waqar Younis", "vvip", 8, 300, 20000),
    ("wasim-akram", "Wasim Akram", "vvip", 9, 300, 20000), ("zaheer-abbas", "Zaheer Abbas", "vvip", 16, 300, 20000),
    ("fazal-mahmood", "Fazal Mahmood", "vip", 2, 800, 12000), ("imran-khan", "Imran Khan", "vip", 15, 800, 12000),
    ("rajas", "Raja's", "premium", 7, 1500, 8000), ("saeed-anwar", "Saeed Anwar", "premium", 10, 1500, 8000),
    ("abdul-qadir", "Abdul Qadir", "first", 6, 1500, 5000), ("sarfaraz-nawaz", "Sarfaraz Nawaz", "first", 11, 1500, 5000),
    ("ah-kardar", "A.H. Kardar", "first", 3, 1500, 5000), ("javed-miandad", "Javed Miandad", "first", 14, 1500, 5000),
    ("hanif-muhammad", "Hanif Muhammad", "general", 5, 3000, 1500), ("imtiaz-ahmed", "Imtiaz Ahmed", "general", 4, 3000, 1500),
    ("saeed-ahmed", "Saeed Ahmed", "general", 12, 3000, 1500), ("inzimam", "Inzimam", "general", 13, 3000, 1500),
]
PASSWORD = "password123"  # dev only
CAT_NAME = {"vvip": "VVIP", "vip": "VIP", "premium": "Premium", "first": "First Class", "general": "General", "pavilion": "Main Pavilion"}


def user(db, email, role, name):
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        u = User(email=email, password_hash=hash_password(PASSWORD), role=role, full_name=name)
        db.add(u)
    return u


def main():
    with SessionLocal() as db:
        if db.scalar(select(Venue).where(Venue.name == "Gaddafi Stadium")):
            print("Already seeded")
            return
        v = Venue(name="Gaddafi Stadium", city="Lahore")
        db.add(v)
        db.flush()
        encs = {}
        for code, name, cat, gate, cap, _ in STANDS:
            e = Enclosure(venue_id=v.id, name=name, code=code, category=cat, gate_number=gate, capacity=cap)
            db.add(e)
            encs[code] = e
        gates = {n: Gate(venue_id=v.id, name=f"Gate {n}", number=n) for n in range(1, 17)}
        db.add_all(gates.values())
        db.flush()
        now = datetime.now(timezone.utc).replace(hour=10, minute=0, second=0, microsecond=0)
        def match(name, start_days, n_days, id_match, away, fmt, number=None):
            ev = Event(venue_id=v.id, name=name, published=True, requires_cnic=id_match,
                       sale_opens_at=now - timedelta(days=1),
                       home_team="pk", away_team=away, match_format=fmt, match_number=number)
            ev.days = [EventDay(starts_at=now + timedelta(days=start_days + i)) for i in range(n_days)]
            db.add(ev)
            db.flush()
            for d in ev.days:
                for code, _, _, _, cap, price in STANDS:
                    db.add(TicketCategory(event_day_id=d.id, enclosure_id=encs[code].id,
                                          category_name=CAT_NAME[encs[code].category], price_pkr=price, capacity=cap))
            return ev
        test = match("Pakistan v England · 1st Test", 30, 3, True, "gb-eng", "test", 1)
        match("Pakistan v Australia · T20I", 45, 1, False, "au", "t20i")
        db.flush()
        user(db, "admin@example.com", Role.pcb_admin, "PCB Admin")
        op = user(db, "gate10@example.com", Role.gate_operator, "Gate 10 Operator")
        user(db, "fan@example.com", Role.customer, "Muhammad Ahmed Khan")
        db.flush()
        db.add(GateAssignment(user_id=op.id, gate_id=gates[10].id, event_day_id=test.days[0].id))
        db.commit()
        print("Seeded. Logins (password %s): admin@example.com, gate10@example.com, fan@example.com" % PASSWORD)


if __name__ == "__main__":
    main()
