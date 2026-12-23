from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from . import projections, seating, services
from .config import settings
from .venues import create_from_profile, profiles
from .db import get_db
from .models import (Booking, BookingItem, BookingStatus, CnicClaim, Enclosure, Event, EventDay,
                     GateAssignment, Role, ScanLog, SeatHold, TicketCategory, User, Venue)
from .ratelimit import by_ip, check
from .security import (current_user, hash_password, make_token, require_roles,
                       verify_password)

router = APIRouter()
DUMMY_HASH = hash_password("not-a-real-password")
admin = require_roles(Role.pcb_admin, Role.sysadmin)


# ---------- auth ----------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    full_name: str = ""
    phone: str = ""


class LoginIn(BaseModel):
    email: EmailStr
    password: str


@router.post("/auth/register", dependencies=[by_ip("auth", "rate_auth_per_min")])
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if len(body.password) < 8:
        raise HTTPException(422, "Password must be at least 8 characters")
    if db.scalar(select(User).where(User.email == body.email.lower())):
        raise HTTPException(409, "Email already registered")
    u = User(email=body.email.lower(), password_hash=hash_password(body.password),
             full_name=body.full_name, phone=body.phone, role=Role.customer)
    db.add(u)
    db.commit()
    return {"token": make_token(u)}


@router.post("/auth/login", dependencies=[by_ip("auth", "rate_auth_per_min")])
def login(body: LoginIn, db: Session = Depends(get_db)):
    check(f"login:{body.email.lower()}", settings.rate_login_per_email, 300)  # slows password guessing
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    # always run a hash check so response time doesn't reveal whether the email exists
    ok = verify_password(body.password, u.password_hash if u else DUMMY_HASH)
    if not u or not ok:
        raise HTTPException(401, "Invalid credentials")
    return {"token": make_token(u), "role": u.role.value}


@router.get("/me")
def me(u: User = Depends(current_user)):
    return {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role.value}


# ---------- admin: venue / events / inventory ----------
class VenueIn(BaseModel):
    name: str
    city: str = ""


class EnclosureIn(BaseModel):
    name: str
    capacity: int = Field(gt=0)
    code: str = ""
    category: str = "general"
    gate_number: Optional[int] = None


class EventIn(BaseModel):
    venue_id: str
    name: str
    sale_opens_at: Optional[datetime] = None
    sale_closes_at: Optional[datetime] = None
    day_starts_at: list[datetime]
    requires_cnic: bool = False
    home_team: Optional[str] = None
    away_team: Optional[str] = None
    match_format: Optional[str] = None
    match_number: Optional[int] = None
    series: Optional[str] = None
    category: Optional[str] = None


class InventoryIn(BaseModel):
    event_day_id: str
    enclosure_id: str
    category_name: str = "General"
    price_pkr: int = Field(ge=0)
    capacity: int = Field(ge=0)


@router.post("/admin/venues")
def create_venue(b: VenueIn, db: Session = Depends(get_db), a: User = Depends(admin)):
    v = Venue(name=b.name, city=b.city)
    db.add(v)
    services.audit(db, a.id, "venue.create", b.name)
    db.commit()
    return {"id": v.id}


@router.post("/admin/venue-profiles/{slug}")
def provision_profile(slug: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    profile = profiles().get(slug)
    if not profile:
        raise HTTPException(404, "Unknown venue profile")
    try:
        venue = create_from_profile(db, profile)
        services.audit(db, a.id, "venue.create", venue.name)
        db.commit()
    except IntegrityError:
        db.rollback()
        if db.scalar(select(Venue.id).where(Venue.profile_slug == slug)):
            raise HTTPException(409, "Venue profile already provisioned")
        raise
    return {"id": venue.id}


@router.post("/admin/venues/{venue_id}/enclosures")
def create_enclosure(venue_id: str, b: EnclosureIn, db: Session = Depends(get_db),
                     a: User = Depends(admin)):
    if not db.get(Venue, venue_id):
        raise HTTPException(404, "Venue not found")
    e = Enclosure(venue_id=venue_id, name=b.name, capacity=b.capacity, code=b.code,
                  category=b.category, gate_number=b.gate_number)
    db.add(e)
    services.audit(db, a.id, "enclosure.create", b.name)
    db.commit()
    return {"id": e.id}


@router.post("/admin/events")
def create_event(b: EventIn, db: Session = Depends(get_db), a: User = Depends(admin)):
    _check_category(b.category)
    if not db.get(Venue, b.venue_id):
        raise HTTPException(404, "Venue not found")
    ev = Event(venue_id=b.venue_id, name=b.name, sale_opens_at=b.sale_opens_at,
               sale_closes_at=b.sale_closes_at, requires_cnic=b.requires_cnic,
               category=b.category or "men", home_team=b.home_team, away_team=b.away_team, match_format=b.match_format,
               match_number=b.match_number, series=b.series)
    ev.days = [EventDay(starts_at=d) for d in b.day_starts_at]
    db.add(ev)
    services.audit(db, a.id, "event.create", b.name)
    db.commit()
    return {"id": ev.id, "day_ids": [d.id for d in ev.days]}


class DayIn(BaseModel):
    id: Optional[str] = None
    starts_at: datetime


def _check_category(c):
    if c is not None and c not in ("men", "women"):
        raise HTTPException(422, "Category must be men or women")


class EventPatch(BaseModel):
    name: Optional[str] = None
    sale_opens_at: Optional[datetime] = None
    sale_closes_at: Optional[datetime] = None
    requires_cnic: Optional[bool] = None
    home_team: Optional[str] = None
    away_team: Optional[str] = None
    match_format: Optional[str] = None
    match_number: Optional[int] = None
    series: Optional[str] = None
    category: Optional[str] = None
    days: Optional[list[DayIn]] = None


def _day_has_sales(db: Session, day_id: str) -> bool:
    return db.scalar(select(BookingItem.id).join(TicketCategory, BookingItem.inventory_id == TicketCategory.id)
                     .where(TicketCategory.event_day_id == day_id).limit(1)) is not None


@router.get("/admin/events/{event_id}")
def admin_event_detail(event_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(404, "Event not found")
    days = sorted(ev.days, key=lambda d: d.starts_at)
    rows = db.scalars(select(TicketCategory).where(TicketCategory.event_day_id.in_([d.id for d in days]))).all()
    return {"id": ev.id, "name": ev.name, "venue_id": ev.venue_id, "published": ev.published,
            "requires_cnic": ev.requires_cnic, "category": ev.category, "home_team": ev.home_team,
            "away_team": ev.away_team, "match_format": ev.match_format, "match_number": ev.match_number,
            "series": ev.series, "sale_opens_at": ev.sale_opens_at,
            "sale_closes_at": ev.sale_closes_at,
            "days": [{"id": d.id, "starts_at": d.starts_at, "has_sales": _day_has_sales(db, d.id)} for d in days],
            "inventory": [{"id": r.id, "event_day_id": r.event_day_id, "enclosure_id": r.enclosure_id,
                           "price_pkr": r.price_pkr, "capacity": r.capacity, "sold": r.sold,
                           "reserved": r.reserved} for r in rows]}


@router.patch("/admin/events/{event_id}")
def update_event(event_id: str, b: EventPatch, db: Session = Depends(get_db), a: User = Depends(admin)):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(404, "Event not found")
    sent = b.model_fields_set
    _check_category(b.category)
    if "name" in sent and b.name is not None:
        if not b.name.strip():
            raise HTTPException(422, "Match name is required")
        ev.name = b.name.strip()
    if "sale_opens_at" in sent:
        ev.sale_opens_at = b.sale_opens_at
    if "sale_closes_at" in sent:
        ev.sale_closes_at = b.sale_closes_at
    if ev.sale_opens_at and ev.sale_closes_at and ev.sale_closes_at <= ev.sale_opens_at:
        raise HTTPException(422, "Sales must close after they open")
    if b.requires_cnic is not None:
        ev.requires_cnic = b.requires_cnic
    for f in ("category", "home_team", "away_team", "match_format", "match_number", "series"):
        if f in sent:
            setattr(ev, f, getattr(b, f))
    if b.days is not None:
        if not b.days:
            raise HTTPException(422, "A match needs at least one day")
        existing = {d.id: d for d in ev.days}
        keep = {d.id for d in b.days if d.id}
        if not keep:
            raise HTTPException(422, "Keep at least one existing match day, then add new ones")
        if keep - existing.keys():
            raise HTTPException(404, "Unknown match day")
        for d in list(ev.days):
            if d.id not in keep:
                if _day_has_sales(db, d.id):
                    raise HTTPException(409, "A day with bookings can't be removed")
                db.execute(delete(TicketCategory).where(TicketCategory.event_day_id == d.id))
                db.execute(update(ScanLog).where(ScanLog.event_day_id == d.id).values(event_day_id=None))
                db.execute(delete(GateAssignment).where(GateAssignment.event_day_id == d.id))
                db.delete(d)
        template = next((existing[i.id] for i in b.days if i.id), None)
        tmpl_rows = db.scalars(select(TicketCategory).where(
            TicketCategory.event_day_id == template.id)).all() if template else []
        for din in b.days:
            if din.id:
                existing[din.id].starts_at = din.starts_at
            else:
                nd = EventDay(event_id=ev.id, starts_at=din.starts_at)
                db.add(nd)
                db.flush()
                for r in tmpl_rows:
                    db.add(TicketCategory(event_day_id=nd.id, enclosure_id=r.enclosure_id,
                                          category_name=r.category_name, price_pkr=r.price_pkr,
                                          capacity=r.capacity))
    services.audit(db, a.id, "event.update", event_id)
    db.commit()
    return {"id": ev.id}


@router.delete("/admin/events/{event_id}")
def delete_event(event_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(404, "Event not found")
    day_ids = [d.id for d in ev.days]
    if any(_day_has_sales(db, i) for i in day_ids):
        raise HTTPException(409, "This match has bookings and can't be deleted. Unpublish it instead.")
    db.execute(delete(TicketCategory).where(TicketCategory.event_day_id.in_(day_ids)))
    db.execute(update(ScanLog).where(ScanLog.event_day_id.in_(day_ids)).values(event_day_id=None))
    db.execute(delete(GateAssignment).where(GateAssignment.event_day_id.in_(day_ids)))
    db.execute(delete(CnicClaim).where(CnicClaim.event_id == event_id))
    for d in list(ev.days):
        db.delete(d)
    db.delete(ev)
    services.audit(db, a.id, "event.delete", f"{event_id} {ev.name}")
    db.commit()
    return {"deleted": True}


@router.delete("/admin/inventory/{inventory_id}")
def delete_inventory(inventory_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    inv = db.get(TicketCategory, inventory_id)
    if not inv:
        raise HTTPException(404, "Inventory not found")
    if inv.sold or inv.reserved or db.scalar(select(BookingItem.id).where(
            BookingItem.inventory_id == inv.id).limit(1)):
        raise HTTPException(409, "This stand already has bookings and can't be removed from the match")
    db.delete(inv)
    services.audit(db, a.id, "inventory.delete", inventory_id)
    db.commit()
    return {"deleted": True}


@router.post("/admin/events/{event_id}/publish")
def publish(event_id: str, published: bool = True, db: Session = Depends(get_db),
            a: User = Depends(admin)):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(404, "Event not found")
    ev.published = published
    services.audit(db, a.id, "event.publish", f"{event_id}={published}")
    db.commit()
    return {"published": ev.published}


@router.put("/admin/events/{event_id}/requires-cnic")
def set_requires_cnic(event_id: str, value: bool, db: Session = Depends(get_db), a: User = Depends(admin)):
    ev = db.get(Event, event_id)
    if not ev:
        raise HTTPException(404, "Event not found")
    ev.requires_cnic = value
    services.audit(db, a.id, "event.requires_cnic", f"{event_id}={value}")
    db.commit()
    return {"requires_cnic": value}


@router.post("/admin/inventory")
def set_inventory(b: InventoryIn, db: Session = Depends(get_db), a: User = Depends(admin)):
    enc = db.get(Enclosure, b.enclosure_id)
    day = db.get(EventDay, b.event_day_id)
    if not enc or not day:
        raise HTTPException(404, "Enclosure or day not found")
    if enc.venue_id != db.get(Event, day.event_id).venue_id:
        raise HTTPException(422, "Enclosure belongs to another venue")
    if b.capacity > enc.capacity:
        raise HTTPException(422, "Capacity exceeds enclosure capacity")
    inv = TicketCategory(**b.model_dump())
    db.add(inv)
    services.audit(db, a.id, "inventory.create", f"{b.enclosure_id}/{b.event_day_id}")
    db.commit()
    return {"id": inv.id}


class InventoryPatch(BaseModel):
    price_pkr: Optional[int] = None
    capacity: Optional[int] = None


@router.patch("/admin/inventory/{inventory_id}")
def patch_inventory(inventory_id: str, b: InventoryPatch, db: Session = Depends(get_db), a: User = Depends(admin)):
    inv = db.get(TicketCategory, inventory_id)
    if not inv:
        raise HTTPException(404, "Inventory not found")
    if b.price_pkr is not None:
        if b.price_pkr < 0:
            raise HTTPException(422, "Price must be positive")
        inv.price_pkr = b.price_pkr  # existing bookings keep the price they were made at
    if b.capacity is not None:
        enc = db.get(Enclosure, inv.enclosure_id)
        if b.capacity > enc.capacity:
            raise HTTPException(422, "Capacity exceeds stand capacity")
        if b.capacity < inv.sold + inv.reserved:
            raise HTTPException(422, "Capacity is below tickets already sold or held")
        inv.capacity = b.capacity
    services.audit(db, a.id, "inventory.update", f"{inventory_id} price={b.price_pkr} capacity={b.capacity}")
    db.commit()
    return {"id": inv.id, "price_pkr": inv.price_pkr, "capacity": inv.capacity}


# ---------- public browse ----------
@router.get("/site", dependencies=[by_ip("public", "rate_public_per_min")])
def site_info(db: Session = Depends(get_db)):
    """Public site configuration, so the web app shows live values instead of hardcoded ones."""
    venues = db.scalars(select(Venue).limit(2)).all()
    v = venues[0] if len(venues) == 1 else None
    return {"server_time": datetime.now(timezone.utc), "org_name": settings.org_name, "site_name": settings.site_name,
            "venue": v.name if v else None, "city": v.city if v else None,
            "reservation_minutes": settings.reservation_ttl_minutes,
            "max_tickets_per_booking": settings.max_tickets_per_booking, "demo_mode": settings.demo_mode}


@router.post("/admin/demo/reset")
def demo_reset(db: Session = Depends(get_db), a: User = Depends(admin)):
    """Demo only: wipe all sales and matches and reload the sample data."""
    if not settings.demo_mode:
        raise HTTPException(404, "Not found")
    from . import seed
    seed.reset_data(db)
    seed.load_sample(db)
    db.commit()
    return {"status": "reset"}


@router.post("/admin/demo/crowd-entering")
def demo_crowd_entering(db: Session = Depends(get_db), a: User = Depends(admin)):
    """Demo only: let a few hundred more fans through the gates of today's match, so the live page moves."""
    if not settings.demo_mode:
        raise HTTPException(404, "Not found")
    import random
    from .models import Gate, GateAssignment, ScanLog, Ticket, TicketRedemption, TicketStatus
    t = datetime.now(timezone.utc)
    day = next((d for d in db.scalars(select(EventDay)) if services._aware(d.starts_at).date() == t.date()), None)
    if not day:
        raise HTTPException(409, "No match is under way today. Reset the demo data first.")
    staff = {g.gate_id: g.user_id for g in db.scalars(select(GateAssignment).where(GateAssignment.event_day_id == day.id))}
    venue_id = db.get(Event, day.event_id).venue_id
    gate_no = {e.id: e.gate_number or 1 for e in db.scalars(select(Enclosure).where(Enclosure.venue_id == venue_id))}
    gate_by_no = {g.number: g.id for g in db.scalars(select(Gate).where(Gate.venue_id == venue_id))}
    rows = db.execute(select(Ticket, TicketCategory.enclosure_id).join(TicketCategory, TicketCategory.id == Ticket.inventory_id)
                      .where(Ticket.event_day_id == day.id, Ticket.status == TicketStatus.issued).limit(400)).all()
    rnd, n = random.Random(), 0
    for tk, enc_id in rows:
        gid = gate_by_no.get(gate_no.get(enc_id, 1))
        if gid not in staff:
            continue
        at = t - timedelta(seconds=rnd.randint(0, 240))
        tk.status, tk.redeemed_at = TicketStatus.redeemed, at
        db.add(TicketRedemption(ticket_id=tk.id, gate_id=gid, operator_id=staff[gid], redeemed_at=at, offline=False))
        db.add(ScanLog(ticket_id=tk.id, gate_id=gid, operator_id=staff[gid], result="admitted", event_day_id=day.id, created_at=at))
        n += 1
    for g in db.scalars(select(Gate).where(Gate.id.in_(list(staff)))):
        g.last_seen_at = t
    db.commit()
    return {"admitted": n}


@router.post("/admin/demo/sale-in-a-minute")
def demo_sale_in_a_minute(db: Session = Depends(get_db), a: User = Depends(admin)):
    """Demo only: make the next not-yet-open match open for sale 60 seconds from now (for the live countdown)."""
    if not settings.demo_mode:
        raise HTTPException(404, "Not found")
    now_ = datetime.now(timezone.utc)
    view = projections.read(db, "event", "/events")
    if view is not None:
        return view
    evs = db.scalars(select(Event).where(Event.published.is_(True))).all()
    ev = next((e for e in evs if e.sale_opens_at and services._aware(e.sale_opens_at) > now_ and "India" in e.name), None) \
        or next((e for e in evs if e.sale_opens_at is None or services._aware(e.sale_opens_at) > now_), None)
    if not ev:
        raise HTTPException(409, "Every match is already on sale. Reset the demo data first.")
    ev.sale_opens_at = now_ + timedelta(seconds=60)
    services.audit(db, a.id, "demo.sale_in_a_minute", ev.id)
    db.commit()
    return {"event_id": ev.id, "name": ev.name, "opens_at": ev.sale_opens_at}


@router.get("/events", dependencies=[by_ip("public", "rate_public_per_min")])
def list_events(db: Session = Depends(get_db)):
    evs = db.scalars(select(Event).where(Event.published.is_(True))).all()
    venues = {v.id: v for v in db.scalars(select(Venue))}
    return [{"id": e.id, "name": e.name, "venue_id": e.venue_id,
             "venue": venues[e.venue_id].name, "city": venues[e.venue_id].city, "requires_cnic": e.requires_cnic,
             "category": e.category, "home_team": e.home_team, "away_team": e.away_team, "match_format": e.match_format,
             "match_number": e.match_number, "series": e.series,
             "sale_opens_at": e.sale_opens_at, "sale_closes_at": e.sale_closes_at,
             "days": [{"id": d.id, "starts_at": d.starts_at} for d in sorted(e.days, key=lambda d: d.starts_at)]}
            for e in evs]


@router.get("/event-days/{day_id}/availability", dependencies=[by_ip("public", "rate_public_per_min")])
def availability(day_id: str, db: Session = Depends(get_db)):
    view = projections.read(db, "day", projections.resource("/days/", day_id), day_id)
    return view if view is not None else sql_availability(day_id, db)


def sql_availability(day_id, db):
    day = db.get(EventDay, day_id)
    ev = db.get(Event, day.event_id) if day else None
    if not ev or not ev.published:
        raise HTTPException(404, "Match not found")
    rows = db.scalars(select(TicketCategory).join(Enclosure).where(
        TicketCategory.event_day_id == day_id, Enclosure.venue_id == ev.venue_id)).all()
    encs = {e.id: e for e in db.scalars(select(Enclosure).where(Enclosure.id.in_([r.enclosure_id for r in rows])))}
    return [{"inventory_id": r.id, "enclosure_id": r.enclosure_id, "category": r.category_name,
             "stand_code": encs[r.enclosure_id].code, "stand_name": encs[r.enclosure_id].name,
             "stand_category": encs[r.enclosure_id].category, "gate_number": encs[r.enclosure_id].gate_number,
             "price_pkr": r.price_pkr, "capacity": r.capacity,
             "available": r.capacity - r.sold - r.reserved} for r in rows]


@router.get("/event-days/{day_id}/stands/{code}/seats", dependencies=[by_ip("public", "rate_public_per_min")])
def seat_map(day_id: str, code: str, db: Session = Depends(get_db)):
    """Blocks, rows and taken seats of one stand for one match day (seat ids inside a block are 'ROW-NUMBER')."""
    return _seat_map(db, day_id, Enclosure.code == code)


@router.get("/event-days/{day_id}/inventory/{inventory_id}/seats", dependencies=[by_ip("public", "rate_public_per_min")])
def inventory_seats(day_id: str, inventory_id: str, db: Session = Depends(get_db)):
    return _seat_map(db, day_id, TicketCategory.id == inventory_id)


def _seat_map(db, day_id, selector):
    row = db.execute(select(TicketCategory, Enclosure, Event)
                     .join(Enclosure, Enclosure.id == TicketCategory.enclosure_id)
                     .join(EventDay, EventDay.id == TicketCategory.event_day_id)
                     .join(Event, Event.id == EventDay.event_id)
                     .where(TicketCategory.event_day_id == day_id, Enclosure.venue_id == Event.venue_id, selector)).first()
    if not row or not row[2].published:
        raise HTTPException(404, "Stand not found")
    inv, enc, _ = row
    taken: dict = {}
    for x in db.scalars(select(SeatHold.seat).where(SeatHold.inventory_id == inv.id)):
        b, rest = x.split("-", 1)
        taken.setdefault(b, []).append(rest)
    blocks = seating.layout(enc.capacity, seating.configured_blocks(enc))
    return {"inventory_id": inv.id, "stand_code": enc.code, "stand_name": enc.name,
            "price_pkr": inv.price_pkr, "available": inv.capacity - inv.sold - inv.reserved,
            "tiers": max(t for _, t, _, _ in blocks) + 1, "cols": max(c for _, _, c, _ in blocks) + 1,
            "blocks": [{"code": b, "tier": t, "col": c, "rows": [{"label": r, "seats": n} for r, n in rows],
                        "taken": taken.get(b, [])} for b, t, c, rows in blocks]}


@router.get("/events/{event_id}/venue-map", dependencies=[by_ip("public", "rate_public_per_min")])
def venue_map(event_id: str, db: Session = Depends(get_db)):
    venue = db.scalar(select(Venue).join(Event).where(Event.id == event_id, Event.published.is_(True)))
    if not venue:
        raise HTTPException(404, "Match not found")
    profile = profiles().get(venue.profile_slug)
    return profile.stadium_map() if profile else None


@router.get("/events/{event_id}", dependencies=[by_ip("public", "rate_public_per_min")])
def event_detail(event_id: str, db: Session = Depends(get_db)):
    view = projections.read(db, "event", projections.resource("/events/", event_id), event_id)
    return view if view is not None else sql_event_detail(event_id, db)


def sql_event_detail(event_id, db):
    e = db.get(Event, event_id)
    if not e or not e.published:
        raise HTTPException(404, "Match not found")
    v = db.get(Venue, e.venue_id)
    return {"id": e.id, "name": e.name, "venue": v.name, "city": v.city, "requires_cnic": e.requires_cnic,
            "category": e.category, "home_team": e.home_team, "away_team": e.away_team, "match_format": e.match_format,
            "match_number": e.match_number, "series": e.series,
            "sale_opens_at": e.sale_opens_at, "sale_closes_at": e.sale_closes_at,
            "days": [{"id": d.id, "starts_at": d.starts_at} for d in sorted(e.days, key=lambda d: d.starts_at)]}


@router.get("/admin/events")
def admin_events(db: Session = Depends(get_db), a: User = Depends(admin)):
    return [{"id": e.id, "name": e.name, "published": e.published, "requires_cnic": e.requires_cnic,
             "category": e.category, "sale_opens_at": e.sale_opens_at, "sale_closes_at": e.sale_closes_at,
             "venue_id": e.venue_id, "days": [{"id": d.id, "starts_at": d.starts_at} for d in sorted(e.days, key=lambda d: d.starts_at)]}
            for e in db.scalars(select(Event).order_by(Event.name))]


@router.get("/admin/venues")
def admin_venues(db: Session = Depends(get_db), a: User = Depends(admin)):
    return [{"id": v.id, "name": v.name, "city": v.city, "profile_slug": v.profile_slug,
             "categories": profiles()[v.profile_slug].categories if v.profile_slug in profiles() else {},
             "enclosures": [{"id": e.id, "name": e.name, "code": e.code, "category": e.category,
                             "capacity": e.capacity, "gate_number": e.gate_number} for e in v.enclosures]}
            for v in db.scalars(select(Venue))]


def _with_event(db: Session, bookings: list) -> list:
    """Booking rows plus what and where: each line's stand and the match (one query for all bookings)."""
    ids = {i.inventory_id for b in bookings for i in b.items}
    rows = db.execute(select(TicketCategory, EventDay, Event, Enclosure, Venue)
                      .join(EventDay, EventDay.id == TicketCategory.event_day_id)
                      .join(Event, Event.id == EventDay.event_id)
                      .join(Enclosure, Enclosure.id == TicketCategory.enclosure_id)
                      .join(Venue, Venue.id == Event.venue_id)
                      .where(TicketCategory.id.in_(ids))).all() if ids else []
    info = {t.id: (d, e, enc, v) for t, d, e, enc, v in rows}
    out = []
    for b in bookings:
        o = _booking_out(b)
        for it in o["items"]:
            if it["inventory_id"] in info:
                it["enclosure"] = info[it["inventory_id"]][2].name
        first = next((info[i.inventory_id] for i in b.items if i.inventory_id in info), None)
        if first:
            d, e, _, v = first
            o["event"] = {"name": e.name, "home_team": e.home_team, "away_team": e.away_team, "category": e.category,
                          "starts_at": d.starts_at, "venue": v.name}
        out.append(o)
    return out


@router.get("/bookings/{booking_id}")
def get_booking(booking_id: str, db: Session = Depends(get_db), u: User = Depends(current_user)):
    b = db.get(Booking, booking_id)
    if not b or b.user_id != u.id:
        raise HTTPException(404, "Booking not found")
    return _with_event(db, [b])[0]


# ---------- bookings ----------
class BookingLine(BaseModel):
    inventory_id: str
    quantity: int
    seats: Optional[list[str]] = None  # chosen seats, e.g. ["A2-F-12"]; picked automatically when left out


class BookingIn(BaseModel):
    items: list[BookingLine]
    buyer_name: str = ""
    cnic: Optional[str] = None  # buyer's own CNIC; required only for ID-verified matches


def _booking_out(b: Booking):
    return {"id": b.id, "status": b.status.value, "total_pkr": b.total_pkr,
            "expires_at": b.expires_at,
            "items": [{"inventory_id": i.inventory_id, "quantity": i.quantity,
                       "unit_price_pkr": i.unit_price_pkr} for i in b.items],
            "seats": [h.seat for h in sorted(b.seat_holds, key=lambda h: h.seat)]}


@router.post("/bookings")
def create_booking(body: BookingIn, idempotency_key: Optional[str] = Header(None),
                   db: Session = Depends(get_db), u: User = Depends(current_user)):
    check(f"book:{u.id}", settings.rate_booking_per_min)
    b = services.reserve(db, u.id, [(i.inventory_id, i.quantity, i.seats) for i in body.items],
                         idempotency_key, buyer_name=body.buyer_name or u.full_name, cnic=body.cnic)
    return _booking_out(b)


@router.get("/bookings")
def my_bookings(db: Session = Depends(get_db), u: User = Depends(current_user)):
    view = projections.read(db, "booking", projections.resource("/users/", u.id, "/bookings"), owner=u.id)
    if view is not None:
        return view
    rows = db.scalars(select(Booking).where(Booking.user_id == u.id)
                      .order_by(Booking.created_at.desc())).all()
    return _with_event(db, rows)


@router.post("/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: str, db: Session = Depends(get_db), u: User = Depends(current_user)):
    b = db.get(Booking, booking_id)
    if not b or b.user_id != u.id:
        raise HTTPException(404, "Booking not found")
    if not services.release(db, b, BookingStatus.cancelled):
        raise HTTPException(409, "Booking is not pending")
    return {"status": "cancelled"}
