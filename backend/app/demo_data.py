"""Sample activity for the demo, so every screen has something to show: customers, confirmed bookings, payments,
tickets, gate scans, refunds and an audit trail. All of it is FAKE. Loaded with the sample matches (seed.py).

Bulk rows are written directly (fast, thousands of rows); the few pending/failed payments and refunds go through the
real booking and payment code so they behave exactly like live ones."""
import enum
import random
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import insert, select, update

from . import pii, seating, services
from .models import (AuditLog, SeatHold, Booking, BookingItem, BookingStatus, CnicClaim, Enclosure, Event, EventDay, Gate,
                     GateAssignment, PaymentStatus, PaymentTransaction, RefundRequest, Role, ScanLog, Ticket,
                     TicketCategory, TicketRedemption, TicketStatus, User)
from .payments import service as pay_service
from .security import hash_password
from .services import _aware

NAMES = [
    "Ahmed Raza", "Ali Hassan", "Usman Tariq", "Bilal Ahmad", "Hamza Sheikh", "Fahad Mehmood", "Zain Abbas", "Saad Iqbal",
    "Hassan Raza", "Talha Mahmood", "Danish Khan", "Imran Shah", "Kamran Akmal", "Faisal Nawaz", "Waqas Ali", "Adeel Butt",
    "Shahzaib Malik", "Haris Rauf", "Junaid Siddiqui", "Rizwan Chaudhry", "Asad Javed", "Naveed Anwar", "Salman Qureshi",
    "Taimoor Gill", "Umair Farooq", "Yasir Hussain", "Zubair Aslam", "Owais Cheema", "Moiz Baig", "Arslan Dar",
    "Ayesha Khan", "Fatima Noor", "Sana Malik", "Hira Aslam", "Maryam Iqbal", "Zainab Ali", "Noor Fatima", "Sidra Butt",
    "Amna Sheikh", "Rabia Chaudhry", "Hafsa Raza", "Iqra Javed", "Mahnoor Tariq", "Laiba Ahmed", "Areeba Hassan",
    "Kiran Shahid", "Sehrish Mehmood", "Mehwish Anwar", "Nimra Akram", "Bushra Naeem", "Rashid Latif", "Shoaib Mansoor",
    "Tariq Mehmood", "Nadeem Baig", "Khalid Hussain", "Javed Iqbal", "Aslam Pervez", "Munir Ahmad", "Sajid Ali", "Akram Shah",
]
BASE_FILL = {"general": .55, "first": .5, "premium": .45, "vip": .4, "vvip": .35, "pavilion": .3}
METHODS = [("jazzcash", .38), ("easypaisa", .30), ("card", .20), ("raast", .12)]
# how full each match is (share of the usual fill per stand). Matches not listed here have no sales yet.
FACTOR = {"England": .10, "Australia": .12, "South Africa": .15, "New Zealand": .08, "West Indies": .45, "Bangladesh": .40}
ATTEND = {"West Indies": .90, "Bangladesh": .72}  # share of tickets already scanned in (finished / under way)


def _bulk(db, model, rows):
    """Fast bulk insert: PostgreSQL COPY when available (thousands of rows in a moment), plain executemany otherwise."""
    if not rows:
        return
    if db.get_bind().dialect.name == "postgresql":
        cols = list(rows[0])
        raw = db.connection().connection  # psycopg connection inside the current transaction
        with raw.cursor() as cur, cur.copy(f'COPY "{model.__tablename__}" ({", ".join(cols)}) FROM STDIN') as cp:
            for r in rows:
                cp.write_row([v.value if isinstance(v, enum.Enum) else v for v in (r[c] for c in cols)])
    else:
        for i in range(0, len(rows), 2000):
            db.execute(insert(model), rows[i:i + 2000])


def populate(db, venue_id):
    rnd = random.Random(7)
    now = datetime.now(timezone.utc)
    from .seed import seed_password
    pwd = hash_password(seed_password())
    admin = db.scalar(select(User).where(User.email == "admin@example.com"))
    fan = db.scalar(select(User).where(User.email == "fan@example.com"))

    # ---- customers ----
    custs = []
    for i, name in enumerate(NAMES * 2):
        e = f"{name.lower().replace(' ', '.')}{i // len(NAMES) + 1}@example.com"
        custs.append(dict(id=str(uuid.uuid4()), email=e, password_hash=pwd, full_name=name, phone="",
                          role=Role.customer, created_at=now - timedelta(days=rnd.randint(1, 60))))
    _bulk(db, User, custs)

    # ---- gate staff for the match under way ----
    gates = {g.number: g for g in db.scalars(select(Gate).where(Gate.venue_id == venue_id))}
    ops = {}
    for n, g in gates.items():
        u = User(email=f"operator{n}@example.com", password_hash=pwd, role=Role.gate_operator, full_name=f"Gate {n} Operator")
        db.add(u)
        ops[n] = u
    db.flush()

    enc_gate = {e.id: e.gate_number or 1 for e in db.scalars(select(Enclosure).where(Enclosure.venue_id == venue_id))}
    events = list(db.scalars(select(Event).where(Event.venue_id == venue_id)))
    bk, items, claims, txs, tix, reds, scans, holds = [], [], [], [], [], [], [], []
    inv_sold, first_by_event, cnic_n = {}, {}, 0

    def pick_method():
        r, acc = rnd.random(), 0
        for m, w in METHODS:
            acc += w
            if r <= acc:
                return m
        return "card"

    for ev in events:
        factor = next((f for k, f in FACTOR.items() if k in ev.name), None)
        if factor is None:
            continue
        attend = next((a for k, a in ATTEND.items() if k in ev.name), 0)
        days = list(db.scalars(select(EventDay).where(EventDay.event_id == ev.id).order_by(EventDay.starts_at)))
        for day in days:
            start = _aware(ev.sale_opens_at)
            end = min(now, _aware(day.starts_at)) - timedelta(minutes=5)
            for inv in db.scalars(select(TicketCategory).where(TicketCategory.event_day_id == day.id)):
                enc = db.get(Enclosure, inv.enclosure_id)
                cat = enc.category
                left = min(inv.capacity, int(inv.capacity * BASE_FILL[cat] * factor * rnd.uniform(.8, 1.2)))
                free_seats = iter(seating.fill_order(enc.capacity, rnd, seating.configured_blocks(enc)))  # front rows and middle blocks sell first
                inv_sold[inv.id] = left
                while left > 0:
                    qty = 1 if ev.requires_cnic else min(left, rnd.choice([1, 2, 2, 3, 4]))
                    left -= qty
                    u = rnd.random() ** 2  # most buying happens right when sales open
                    created = start + (end - start) * u
                    confirmed = created + timedelta(seconds=rnd.randint(40, 400))
                    buyer = rnd.choice(custs)
                    bid = str(uuid.uuid4())
                    cnic_enc = None
                    if ev.requires_cnic:
                        cnic_n += 1
                        digits = f"35202{1000000 + cnic_n:07d}{cnic_n % 10}"
                        cnic_enc = pii.encrypt(digits)
                        claims.append(dict(id=str(uuid.uuid4()), event_id=ev.id, cnic_hash=pii.cnic_hash(digits), booking_id=bid))
                    bk.append(dict(id=bid, user_id=buyer["id"], status=BookingStatus.confirmed, idempotency_key=None,
                                   total_pkr=qty * inv.price_pkr, expires_at=created + timedelta(minutes=10),
                                   created_at=created, confirmed_at=confirmed, buyer_name=buyer["full_name"],
                                   cnic_encrypted=cnic_enc))
                    items.append(dict(id=str(uuid.uuid4()), booking_id=bid, inventory_id=inv.id, quantity=qty,
                                      unit_price_pkr=inv.price_pkr))
                    txs.append(dict(id=str(uuid.uuid4()), booking_id=bid, provider="mock",
                                    provider_ref=f"mock_{uuid.uuid4().hex}", amount_pkr=qty * inv.price_pkr,
                                    method=pick_method(), status=PaymentStatus.paid, created_at=created))
                    if cat in ("vip", "first", "premium"):
                        first_by_event.setdefault((ev.id, day.id), (bid, buyer))
                    for _ in range(qty):
                        seat = next(free_seats)
                        holds.append(dict(id=str(uuid.uuid4()), inventory_id=inv.id, seat=seat, booking_id=bid))
                        tid, status, at = str(uuid.uuid4()), TicketStatus.issued, None
                        if attend and rnd.random() < attend:
                            status = TicketStatus.redeemed
                            gate = gates[enc_gate[inv.enclosure_id]]
                            if now.date() == _aware(day.starts_at).date():  # under way: entries over the last ~100 minutes
                                at = now - timedelta(minutes=100 * rnd.random() ** 1.5)
                            else:  # finished: entries in the two hours before the start
                                at = _aware(day.starts_at) - timedelta(minutes=rnd.randint(-30, 120))
                            reds.append(dict(ticket_id=tid, gate_id=gate.id, operator_id=ops[gate.number].id, redeemed_at=at, offline=False))
                            scans.append(dict(id=str(uuid.uuid4()), ticket_id=tid, gate_id=gate.id, operator_id=ops[gate.number].id,
                                              result="admitted", event_day_id=day.id, created_at=at))
                            if rnd.random() < .03:  # someone tries the same ticket again
                                scans.append(dict(id=str(uuid.uuid4()), ticket_id=tid, gate_id=gate.id, operator_id=ops[gate.number].id,
                                                  result="duplicate", event_day_id=day.id, created_at=min(at + timedelta(minutes=rnd.randint(2, 30)), now - timedelta(minutes=1))))
                        tix.append(dict(id=tid, booking_id=bid, inventory_id=inv.id, event_day_id=day.id,
                                        status=status, created_at=confirmed, redeemed_at=at, seat=seat))
            if attend:  # a few bad scans, and staff assigned to this day
                for _ in range(14):
                    g = rnd.choice(list(gates.values()))
                    scans.append(dict(id=str(uuid.uuid4()), ticket_id=None, gate_id=g.id, operator_id=ops[g.number].id, result="invalid",
                                      event_day_id=day.id, created_at=now - timedelta(minutes=rnd.randint(1, 100))))
                if now.date() == _aware(day.starts_at).date():
                    for n, g in gates.items():
                        g.last_seen_at = now - timedelta(seconds=rnd.randint(0, 40))
                        db.add(GateAssignment(user_id=ops[n].id, gate_id=g.id, event_day_id=day.id))

    # the demo fan gets a few real-looking bookings of their own
    mine = {id_ for ev_day, (id_, _) in first_by_event.items() if any(k in db.get(Event, ev_day[0]).name for k in ("Australia", "South Africa", "New Zealand", "England"))}
    for b in bk:
        if b["id"] in mine:
            b["user_id"], b["buyer_name"] = fan.id, fan.full_name

    _bulk(db, Booking, bk)
    _bulk(db, BookingItem, items)
    _bulk(db, CnicClaim, claims)
    _bulk(db, PaymentTransaction, txs)
    _bulk(db, Ticket, tix)
    _bulk(db, SeatHold, holds)
    _bulk(db, TicketRedemption, reds)
    _bulk(db, ScanLog, scans)
    for inv_id, n in inv_sold.items():
        if n:
            db.execute(update(TicketCategory).where(TicketCategory.id == inv_id).values(sold=n))
    db.commit()

    # ---- payments in other states, through the real code ----
    aus = next(e for e in events if "Australia" in e.name)
    aus_day = db.scalar(select(EventDay).where(EventDay.event_id == aus.id))
    invs = list(db.scalars(select(TicketCategory).where(TicketCategory.event_day_id == aus_day.id)))
    buyers = [db.scalar(select(User).where(User.email == c["email"])) for c in rnd.sample(custs, 8)]
    for i, u in enumerate(buyers[:6]):
        b = services.reserve(db, u.id, [(rnd.choice(invs).id, rnd.randint(1, 3))], None, buyer_name=u.full_name)
        tx = pay_service.start_payment(db, b, pick_method())
        if i >= 3:  # three abandoned or declined payments
            tx.status = PaymentStatus.failed
            db.commit()

    # ---- refunds: some waiting for a decision, some decided ----
    refundable = list(db.scalars(select(Booking).join(BookingItem).join(TicketCategory, TicketCategory.id == BookingItem.inventory_id)
                                 .join(EventDay, EventDay.id == TicketCategory.event_day_id)
                                 .where(EventDay.event_id == aus.id, Booking.status == BookingStatus.confirmed,
                                        Booking.user_id != fan.id).limit(12)))
    reasons = ["Can't attend, travelling that day", "Bought the wrong stand", "Match clashes with an exam",
               "Family emergency", "Booked twice by mistake"]
    reqs = [pay_service.request_refund(db, b, reasons[i % len(reasons)]) for i, b in enumerate(refundable[:6])]
    pay_service.decide_refund(db, reqs[0], True)
    pay_service.decide_refund(db, reqs[1], True)
    pay_service.decide_refund(db, reqs[2], False)  # the other three stay in the queue

    # ---- admin trail ----
    for i, (act, detail) in enumerate([
            ("venue.create", "Gaddafi Stadium"), ("event.create", "Pakistan v West Indies · 2nd T20I"),
            ("event.create", "Pakistan v Bangladesh · 1st ODI"), ("event.publish", "Pakistan v Australia · T20I"),
            ("event.update", "Pakistan v India · T20I sale time set"), ("operator.create", "16 gate operators"),
            ("gate.assign", "Gate 10 to Pakistan v India · T20I"), ("refund.decision", f"{reqs[0].id}=True"),
            ("refund.decision", f"{reqs[2].id}=False")]):
        db.add(AuditLog(actor_id=admin.id, action=act, detail=detail, created_at=now - timedelta(hours=len(NAMES) - i * 3)))
    db.commit()
