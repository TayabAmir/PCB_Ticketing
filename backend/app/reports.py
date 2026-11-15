from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from . import services
from .db import get_db
from .models import (Booking, BookingItem, BookingStatus, Enclosure, Event, EventDay,
                     PaymentStatus, PaymentTransaction, Role, Ticket, TicketCategory,
                     TicketStatus, User)
from .security import require_roles

router = APIRouter(prefix="/admin")
admin = require_roles(Role.pcb_admin, Role.sysadmin)


def _page(limit: int, offset: int):
    return min(max(limit, 1), 200), max(offset, 0)


@router.get("/reports/sales")
def sales(event_id: Optional[str] = None, db: Session = Depends(get_db), a: User = Depends(admin)):
    """Per match day and enclosure: capacity/sold/reserved/available + net revenue and refunds.
    Revenue counts confirmed bookings only; refunded bookings are reported separately."""
    q = (select(Event.id, Event.name, EventDay.id, EventDay.starts_at, TicketCategory.id,
                Enclosure.name, TicketCategory.category_name, TicketCategory.price_pkr,
                TicketCategory.capacity, TicketCategory.sold, TicketCategory.reserved)
         .join(EventDay, EventDay.event_id == Event.id)
         .join(TicketCategory, TicketCategory.event_day_id == EventDay.id)
         .join(Enclosure, Enclosure.id == TicketCategory.enclosure_id)
         .order_by(Event.name, EventDay.starts_at, Enclosure.name))
    if event_id:
        q = q.where(Event.id == event_id)
    money = dict(db.execute(
        select(BookingItem.inventory_id,
               func.coalesce(func.sum(case((Booking.status == BookingStatus.confirmed,
                                            BookingItem.quantity * BookingItem.unit_price_pkr), else_=0)), 0),
               ).join(Booking, Booking.id == BookingItem.booking_id)
        .group_by(BookingItem.inventory_id)).all())
    refunded = dict(db.execute(
        select(BookingItem.inventory_id,
               func.coalesce(func.sum(BookingItem.quantity * BookingItem.unit_price_pkr), 0))
        .join(Booking, Booking.id == BookingItem.booking_id)
        .where(Booking.status == BookingStatus.refunded)
        .group_by(BookingItem.inventory_id)).all())
    rows = []
    for (eid, ename, did, starts, inv_id, enc, cat, price, cap, sold, res) in db.execute(q).all():
        rows.append({"event_id": eid, "event": ename, "event_day_id": did, "starts_at": starts,
                     "inventory_id": inv_id, "enclosure": enc, "category": cat, "price_pkr": price,
                     "capacity": cap, "sold": sold, "reserved": res, "available": cap - sold - res,
                     "revenue_pkr": int(money.get(inv_id, 0)),
                     "refunded_pkr": int(refunded.get(inv_id, 0))})
    return {"rows": rows,
            "totals": {"capacity": sum(r["capacity"] for r in rows), "sold": sum(r["sold"] for r in rows),
                       "revenue_pkr": sum(r["revenue_pkr"] for r in rows),
                       "refunded_pkr": sum(r["refunded_pkr"] for r in rows)}}


@router.get("/reports/sales-timeline")
def timeline(start: Optional[datetime] = None, end: Optional[datetime] = None, event_id: Optional[str] = None,
             db: Session = Depends(get_db), a: User = Depends(admin)):
    """Confirmed tickets and revenue per UTC day, by payment-confirmation time."""
    day = func.date(Booking.confirmed_at)
    q = (select(day, func.count(func.distinct(Booking.id)), func.sum(BookingItem.quantity),
                func.sum(BookingItem.quantity * BookingItem.unit_price_pkr))
         .join(BookingItem, BookingItem.booking_id == Booking.id)
         .where(Booking.status == BookingStatus.confirmed, Booking.confirmed_at.is_not(None))
         .group_by(day).order_by(day))
    if event_id:  # only the tickets for this match
        q = (q.join(TicketCategory, TicketCategory.id == BookingItem.inventory_id)
             .join(EventDay, EventDay.id == TicketCategory.event_day_id).where(EventDay.event_id == event_id))
    if start:
        q = q.where(Booking.confirmed_at >= start)
    if end:
        q = q.where(Booking.confirmed_at < end)
    return [{"date": str(d), "bookings": b, "tickets": int(t), "revenue_pkr": int(r)}
            for d, b, t, r in db.execute(q).all()]


def _event_bookings(event_id: str):
    """Booking ids that hold tickets for this match."""
    return (select(BookingItem.booking_id).join(TicketCategory, TicketCategory.id == BookingItem.inventory_id)
            .join(EventDay, EventDay.id == TicketCategory.event_day_id).where(EventDay.event_id == event_id))


@router.get("/bookings")
def bookings(status: Optional[BookingStatus] = None, email: Optional[str] = None, event_id: Optional[str] = None,
             limit: int = 50, offset: int = 0, db: Session = Depends(get_db), a: User = Depends(admin)):
    limit, offset = _page(limit, offset)
    q = select(Booking, User.email).join(User, User.id == Booking.user_id)
    if status:
        q = q.where(Booking.status == status)
    if email:
        q = q.where(User.email.ilike(f"%{email}%"))
    if event_id:
        q = q.where(Booking.id.in_(_event_bookings(event_id)))
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.execute(q.order_by(Booking.created_at.desc()).limit(limit).offset(offset)).all()
    return {"total": total, "items": [
        {"id": b.id, "customer": em, "status": b.status.value, "total_pkr": b.total_pkr,
         "tickets": sum(i.quantity for i in b.items), "created_at": b.created_at,
         "confirmed_at": b.confirmed_at} for b, em in rows]}


@router.get("/payments")
def payments(status: Optional[PaymentStatus] = None, event_id: Optional[str] = None, limit: int = 50, offset: int = 0,
             db: Session = Depends(get_db), a: User = Depends(admin)):
    limit, offset = _page(limit, offset)
    q = select(PaymentTransaction)
    counts = select(PaymentTransaction.status, func.count()).group_by(PaymentTransaction.status)
    if event_id:
        q = q.where(PaymentTransaction.booking_id.in_(_event_bookings(event_id)))
        counts = counts.where(PaymentTransaction.booking_id.in_(_event_bookings(event_id)))
    if status:
        q = q.where(PaymentTransaction.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    by_status = dict(db.execute(counts).all())
    rows = db.scalars(q.order_by(PaymentTransaction.created_at.desc()).limit(limit).offset(offset)).all()
    return {"total": total, "by_status": {k.value: v for k, v in by_status.items()},
            "items": [{"id": t.id, "booking_id": t.booking_id, "provider": t.provider, "method": t.method,
                       "provider_ref": t.provider_ref, "amount_pkr": t.amount_pkr,
                       "status": t.status.value, "created_at": t.created_at} for t in rows]}


@router.get("/tickets")
def tickets(booking_id: Optional[str] = None, status: Optional[TicketStatus] = None, event_id: Optional[str] = None,
            limit: int = 50, offset: int = 0, db: Session = Depends(get_db), a: User = Depends(admin)):
    limit, offset = _page(limit, offset)
    q = select(Ticket)
    if booking_id:
        q = q.where(Ticket.booking_id == booking_id)
    if event_id:
        q = q.where(Ticket.event_day_id.in_(select(EventDay.id).where(EventDay.event_id == event_id)))
    if status:
        q = q.where(Ticket.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.scalars(q.order_by(Ticket.created_at.desc()).limit(limit).offset(offset)).all()
    return {"total": total, "items": [{"id": t.id, "booking_id": t.booking_id, "event_day_id": t.event_day_id,
                                       "status": t.status.value, "redeemed_at": t.redeemed_at} for t in rows]}


@router.post("/tickets/{ticket_id}/void")
def void_ticket(ticket_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    from sqlalchemy import update
    won = db.execute(update(Ticket).where(Ticket.id == ticket_id, Ticket.status == TicketStatus.issued)
                     .values(status=TicketStatus.void)).rowcount
    if won != 1:
        db.rollback()
        raise HTTPException(409, "Ticket not found or not in 'issued' state")
    services.audit(db, a.id, "ticket.void", ticket_id)
    db.commit()
    return {"status": "void"}


@router.get("/audit-logs")
def audit_logs(limit: int = 100, db: Session = Depends(get_db), a: User = Depends(admin)):
    from .models import AuditLog
    rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 500))).all()
    return [{"at": r.created_at, "actor_id": r.actor_id, "action": r.action, "detail": r.detail} for r in rows]
