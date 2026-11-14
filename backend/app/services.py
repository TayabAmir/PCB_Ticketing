from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import settings
from . import pii
from .models import (AuditLog, Booking, BookingItem, BookingStatus, CnicClaim, Event,
                     EventDay, Ticket, TicketCategory, now)


def audit(db: Session, actor_id: Optional[str], action: str, detail: str = ""):
    db.add(AuditLog(actor_id=actor_id, action=action, detail=detail))


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt and dt.tzinfo is None else dt


def reserve(db: Session, user_id: str, lines: list, idempotency_key: Optional[str],
            buyer_name: str = "", cnic: Optional[str] = None) -> Booking:
    """Atomically reserve inventory. lines = [(inventory_id, qty)]."""
    if idempotency_key:
        existing = db.scalar(select(Booking).where(
            Booking.user_id == user_id, Booking.idempotency_key == idempotency_key))
        if existing:
            return existing
    total_qty = sum(q for _, q in lines)
    if not lines or any(q < 1 for _, q in lines):
        raise HTTPException(422, "Invalid quantity")
    if total_qty > settings.max_tickets_per_booking:
        raise HTTPException(422, f"Max {settings.max_tickets_per_booking} tickets per booking")

    # Identity-verified matches: buyer's own CNIC + name required, exactly one ticket.
    events, invs = {}, {}
    cur = datetime.now(timezone.utc)
    for inv_id, _ in lines:
        inv0 = db.get(TicketCategory, inv_id)
        if not inv0:
            raise HTTPException(404, "Unknown ticket category")
        day0 = db.get(EventDay, inv0.event_day_id)
        ev0 = db.get(Event, day0.event_id)
        if not ev0.published:
            raise HTTPException(409, "Sales are not open for this match")
        if cur > _aware(day0.starts_at) + timedelta(days=1):
            raise HTTPException(409, "This match day has already taken place")
        events[ev0.id] = ev0
        invs[inv_id] = inv0
    for ev0 in events.values():
        opens, closes = _aware(ev0.sale_opens_at), _aware(ev0.sale_closes_at)
        if not opens or cur < opens:
            raise HTTPException(409, "Ticket sales for this match have not opened yet")
        if closes and cur > closes:
            raise HTTPException(409, "Ticket sales for this match have closed")
    id_event = next((e for e in events.values() if e.requires_cnic), None)
    cnic_digits = None
    if id_event:
        if len(events) > 1:
            raise HTTPException(422, "ID-verified matches must be booked on their own")
        if total_qty != 1:
            raise HTTPException(422, "This match allows one ticket per CNIC")
        if not buyer_name.strip():
            raise HTTPException(422, "Full name is required for this match")
        try:
            cnic_digits = pii.normalize_cnic(cnic or "")
        except ValueError as e:
            raise HTTPException(422, str(e))

    # Cheap availability check WITHOUT locking: once a stand is sold out, the stampede of later requests is
    # answered immediately and never queues on the stand's counter row.
    for inv_id, qty in lines:
        inv0 = invs[inv_id]
        if inv0.capacity - inv0.sold - inv0.reserved < qty:
            raise HTTPException(409, "Not enough tickets available")

    booking = Booking(user_id=user_id, idempotency_key=idempotency_key, buyer_name=buyer_name.strip(),
                      cnic_encrypted=pii.encrypt(cnic_digits) if cnic_digits else None,
                      expires_at=now() + timedelta(minutes=settings.reservation_ttl_minutes))
    db.add(booking)
    total = 0
    try:
        for inv_id, qty in lines:
            inv = invs[inv_id]
            db.add(BookingItem(booking=booking, inventory_id=inv_id, quantity=qty, unit_price_pkr=inv.price_pkr))
            total += qty * inv.price_pkr
        booking.total_pkr = total
        db.flush()  # every INSERT happens first (booking, items, CNIC claim) ...
        if cnic_digits:
            db.add(CnicClaim(event_id=id_event.id, cnic_hash=pii.cnic_hash(cnic_digits), booking_id=booking.id))
            db.flush()
        # ... and the contended stand counter is locked LAST, held only for this statement and the commit.
        for inv_id, qty in sorted(lines):  # stable order avoids deadlocks
            # Single atomic statement: only succeeds if capacity remains (the authoritative oversell guard).
            res = db.execute(
                update(TicketCategory)
                .where(TicketCategory.id == inv_id,
                       TicketCategory.sold + TicketCategory.reserved + qty <= TicketCategory.capacity)
                .values(reserved=TicketCategory.reserved + qty))
            if res.rowcount != 1:
                raise HTTPException(409, "Not enough tickets available")
        db.commit()
    except IntegrityError:
        db.rollback()  # also undoes the inventory hold
        if idempotency_key:  # a concurrent request with the same key won the race: return its booking
            existing = db.scalar(select(Booking).where(
                Booking.user_id == user_id, Booking.idempotency_key == idempotency_key))
            if existing:
                return existing
        if cnic_digits:
            raise HTTPException(409, "A ticket for this match is already booked with this CNIC")
        raise HTTPException(409, "Could not complete the booking, please try again")
    except Exception:
        db.rollback()
        raise
    return booking


def release_cnic(db: Session, booking_id: str):
    db.execute(delete(CnicClaim).where(CnicClaim.booking_id == booking_id))


def release(db: Session, booking: Booking, new_status: BookingStatus):
    """Release reserved stock for a pending booking (expiry/cancel). Idempotent."""
    res = db.execute(update(Booking)
                     .where(Booking.id == booking.id, Booking.status == BookingStatus.pending)
                     .values(status=new_status))
    if res.rowcount != 1:
        db.rollback()
        return False
    for it in booking.items:
        db.execute(update(TicketCategory).where(TicketCategory.id == it.inventory_id)
                   .values(reserved=TicketCategory.reserved - it.quantity))
    release_cnic(db, booking.id)
    db.commit()
    return True


def expire_stale(db: Session) -> int:
    from . import notifications
    from .models import User
    stale = db.scalars(select(Booking).where(
        Booking.status == BookingStatus.pending, Booking.expires_at < now())).all()
    n = 0
    for b in stale:
        if release(db, b, BookingStatus.expired):
            n += 1
            notifications.safe_send(db.get(User, b.user_id).email, "Booking expired",
                                    f"Your reservation {b.id} expired because payment was not completed.")
    return n


def confirm(db: Session, booking: Booking) -> bool:
    """Move reserved -> sold after verified payment. Idempotent; fails if already expired."""
    res = db.execute(update(Booking)
                     .where(Booking.id == booking.id, Booking.status == BookingStatus.pending)
                     .values(status=BookingStatus.confirmed, confirmed_at=now()))
    if res.rowcount != 1:
        db.rollback()
        return False
    for it in booking.items:
        inv = db.get(TicketCategory, it.inventory_id)
        for _ in range(it.quantity):  # one unique ticket per admission, same transaction
            db.add(Ticket(booking_id=booking.id, inventory_id=it.inventory_id,
                          event_day_id=inv.event_day_id))
    db.flush()  # tickets inserted first; the contended stand counter is locked last, only until the commit
    for it in sorted(booking.items, key=lambda i: i.inventory_id):
        db.execute(update(TicketCategory).where(TicketCategory.id == it.inventory_id)
                   .values(reserved=TicketCategory.reserved - it.quantity,
                           sold=TicketCategory.sold + it.quantity))
    db.commit()
    return True
