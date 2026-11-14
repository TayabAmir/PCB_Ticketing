"""Creates the data set for the load test in the database named by DATABASE_URL (use a throwaway database!).
Usage: DATABASE_URL=... python -m loadtest.setup_data USERS CAPACITY GATES  ->  writes loadtest/data.json"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.db import SessionLocal
from app.models import (Enclosure, Event, EventDay, Gate, GateAssignment, Role, TicketCategory, User, Venue)
from app.security import hash_password, make_token

users_n, capacity, gates_n = (int(x) for x in sys.argv[1:4])
now = datetime.now(timezone.utc)
pw = hash_password("loadtest-password")  # hashed once: bcrypt per user would dominate setup time
with SessionLocal() as db:
    v = Venue(name="Load Test Stadium", city="Lahore"); db.add(v); db.flush()
    enc = Enclosure(venue_id=v.id, name="Load Stand", capacity=capacity * 2, code="load", category="general", gate_number=1)
    db.add(enc); db.flush()
    ev = Event(venue_id=v.id, name="Load Test Match", published=True, sale_opens_at=now - timedelta(days=1),
               home_team="pk", away_team="in", match_format="t20i")
    ev.days = [EventDay(starts_at=now + timedelta(days=7))]
    db.add(ev); db.flush()
    inv = TicketCategory(event_day_id=ev.days[0].id, enclosure_id=enc.id, category_name="General",
                         price_pkr=1500, capacity=capacity)
    db.add(inv)
    gates = [Gate(venue_id=v.id, name=f"Gate {i + 1}", number=i + 1) for i in range(gates_n)]
    db.add_all(gates); db.flush()
    users = [User(email=f"load{i}@example.com", password_hash=pw, role=Role.customer, full_name=f"Load User {i}")
             for i in range(users_n)]
    ops = [User(email=f"op{i}@example.com", password_hash=pw, role=Role.gate_operator) for i in range(gates_n)]
    db.add_all(users + ops); db.flush()
    for op, g in zip(ops, gates):
        db.add(GateAssignment(user_id=op.id, gate_id=g.id, event_day_id=ev.days[0].id))
    db.commit()
    out = {"event_id": ev.id, "day_id": ev.days[0].id, "inventory_id": inv.id, "capacity": capacity,
           "user_tokens": [make_token(u) for u in users], "op_tokens": [make_token(o) for o in ops]}
Path(__file__).with_name("data.json").write_text(json.dumps(out))
print(f"created {users_n} users, {gates_n} gate operators, 1 stand with capacity {capacity}")
