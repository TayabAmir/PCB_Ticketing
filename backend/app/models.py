from __future__ import annotations

import enum
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (CheckConstraint, false, DateTime, Enum, ForeignKey, Integer, JSON,
                        String, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now():
    return datetime.now(timezone.utc)


def uid():
    return str(uuid.uuid4())


class Role(str, enum.Enum):
    customer = "customer"
    pcb_admin = "pcb_admin"
    gate_operator = "gate_operator"
    sysadmin = "sysadmin"


class BookingStatus(str, enum.Enum):
    pending = "pending"
    confirmed = "confirmed"
    expired = "expired"
    cancelled = "cancelled"
    refunded = "refunded"


class TicketStatus(str, enum.Enum):
    issued = "issued"
    redeemed = "redeemed"
    void = "void"


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String)
    full_name: Mapped[str] = mapped_column(String, default="")
    phone: Mapped[str] = mapped_column(String, default="")
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.customer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Venue(Base):
    __tablename__ = "venues"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String)
    city: Mapped[str] = mapped_column(String, default="")
    profile_slug: Mapped[Optional[str]] = mapped_column(String, unique=True, index=True)
    enclosures: Mapped[list[Enclosure]] = relationship(back_populates="venue")


class Enclosure(Base):
    __tablename__ = "enclosures"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"))
    name: Mapped[str] = mapped_column(String)
    capacity: Mapped[int] = mapped_column(Integer)
    code: Mapped[str] = mapped_column(String, default="", server_default="")  # stable slug, keys the map layout
    category: Mapped[str] = mapped_column(String, default="general", server_default="general")
    gate_number: Mapped[Optional[int]] = mapped_column(Integer)  # recommended entry gate
    seat_blocks: Mapped[Optional[list]] = mapped_column(JSON(none_as_null=True))
    venue: Mapped[Venue] = relationship(back_populates="enclosures")


class Event(Base):
    """A match (may span several match days)."""
    __tablename__ = "events"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"))
    name: Mapped[str] = mapped_column(String)
    published: Mapped[bool] = mapped_column(default=False)
    requires_cnic: Mapped[bool] = mapped_column(default=False, server_default=false())
    category: Mapped[str] = mapped_column(String, default="men", server_default="men")  # men|women
    home_team: Mapped[Optional[str]] = mapped_column(String)   # flag code, e.g. "pk", "gb-eng"
    away_team: Mapped[Optional[str]] = mapped_column(String)
    match_format: Mapped[Optional[str]] = mapped_column(String)  # test|odi|t20i|t10|domestic
    match_number: Mapped[Optional[int]] = mapped_column(Integer)
    series: Mapped[Optional[str]] = mapped_column(String)
    sale_opens_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    sale_closes_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    days: Mapped[list[EventDay]] = relationship(back_populates="event")


class EventDay(Base):
    __tablename__ = "event_days"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    event: Mapped[Event] = relationship(back_populates="days")


class TicketCategory(Base):
    """Price point for an enclosure at an event day, with live inventory counters."""
    __tablename__ = "inventory"
    __table_args__ = (
        UniqueConstraint("event_day_id", "enclosure_id"),
        CheckConstraint("sold >= 0 AND reserved >= 0 AND sold + reserved <= capacity",
                        name="ck_inventory_no_oversell"),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    event_day_id: Mapped[str] = mapped_column(ForeignKey("event_days.id"))
    enclosure_id: Mapped[str] = mapped_column(ForeignKey("enclosures.id"))
    category_name: Mapped[str] = mapped_column(String, default="General")
    price_pkr: Mapped[int] = mapped_column(Integer)
    capacity: Mapped[int] = mapped_column(Integer)
    reserved: Mapped[int] = mapped_column(Integer, default=0)
    sold: Mapped[int] = mapped_column(Integer, default=0)


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    status: Mapped[BookingStatus] = mapped_column(Enum(BookingStatus), default=BookingStatus.pending)
    idempotency_key: Mapped[Optional[str]] = mapped_column(String)
    total_pkr: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    buyer_name: Mapped[str] = mapped_column(String, default="", server_default="")
    cnic_encrypted: Mapped[Optional[str]] = mapped_column(String)
    items: Mapped[list[BookingItem]] = relationship(back_populates="booking")
    seat_holds: Mapped[list[SeatHold]] = relationship(viewonly=True)
    __table_args__ = (UniqueConstraint("user_id", "idempotency_key"),)


class BookingItem(Base):
    __tablename__ = "booking_items"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
    inventory_id: Mapped[str] = mapped_column(ForeignKey("inventory.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price_pkr: Mapped[int] = mapped_column(Integer)
    booking: Mapped[Booking] = relationship(back_populates="items")


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    actor_id: Mapped[Optional[str]] = mapped_column(String)
    action: Mapped[str] = mapped_column(String)
    detail: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PaymentStatus(str, enum.Enum):
    initiated = "initiated"
    paid = "paid"
    failed = "failed"
    paid_unfulfilled = "paid_unfulfilled"  # money received but booking already expired/cancelled
    refunded = "refunded"


class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
    provider: Mapped[str] = mapped_column(String)
    provider_ref: Mapped[str] = mapped_column(String, unique=True)
    amount_pkr: Mapped[int] = mapped_column(Integer)
    method: Mapped[Optional[str]] = mapped_column(String)  # card | jazzcash | easypaisa | raast
    status: Mapped[PaymentStatus] = mapped_column(Enum(PaymentStatus), default=PaymentStatus.initiated)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class WebhookEvent(Base):
    """Dedup table: each provider event id is processed once."""
    __tablename__ = "webhook_events"
    id: Mapped[str] = mapped_column(String, primary_key=True)  # provider event id
    provider: Mapped[str] = mapped_column(String)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class RefundStatus(str, enum.Enum):
    requested = "requested"
    approved = "approved"
    rejected = "rejected"


class RefundRequest(Base):
    __tablename__ = "refund_requests"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
    reason: Mapped[str] = mapped_column(String, default="")
    status: Mapped[RefundStatus] = mapped_column(Enum(RefundStatus), default=RefundStatus.requested)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Ticket(Base):
    """One row per admission. Independent id + redemption status."""
    __tablename__ = "tickets"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
    inventory_id: Mapped[str] = mapped_column(ForeignKey("inventory.id"))
    event_day_id: Mapped[str] = mapped_column(ForeignKey("event_days.id"), index=True)
    status: Mapped[TicketStatus] = mapped_column(Enum(TicketStatus), default=TicketStatus.issued)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    redeemed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    seat: Mapped[Optional[str]] = mapped_column(String)  # e.g. "A2-F-12"; see seating.py


class SeatHold(Base):
    """One row per seat that is held (pending booking) or sold. The unique constraint means two bookings can never
    hold the same seat, even under concurrent requests. Rows are deleted when a booking expires, is cancelled or
    refunded, which frees the seat."""
    __tablename__ = "seat_holds"
    __table_args__ = (UniqueConstraint("inventory_id", "seat"),)
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    inventory_id: Mapped[str] = mapped_column(ForeignKey("inventory.id"))
    seat: Mapped[str] = mapped_column(String)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)


class Gate(Base):
    __tablename__ = "gates"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    venue_id: Mapped[str] = mapped_column(ForeignKey("venues.id"))
    name: Mapped[str] = mapped_column(String)
    number: Mapped[Optional[int]] = mapped_column(Integer)
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))  # scanner heartbeat


class GateAssignment(Base):
    """Operator works one gate for one match day at a time."""
    __tablename__ = "gate_assignments"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    gate_id: Mapped[str] = mapped_column(ForeignKey("gates.id"))
    event_day_id: Mapped[str] = mapped_column(ForeignKey("event_days.id"))


class TicketRedemption(Base):
    """Exactly one row per redeemed ticket (unique constraint is the last line of defence)."""
    __tablename__ = "ticket_redemptions"
    ticket_id: Mapped[str] = mapped_column(ForeignKey("tickets.id"), primary_key=True)
    gate_id: Mapped[str] = mapped_column(ForeignKey("gates.id"))
    operator_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    redeemed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    offline: Mapped[bool] = mapped_column(default=False)


class ScanLog(Base):
    """Every scan attempt, admitted or rejected."""
    __tablename__ = "scan_logs"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    ticket_id: Mapped[Optional[str]] = mapped_column(String, index=True)
    gate_id: Mapped[str] = mapped_column(ForeignKey("gates.id"))
    operator_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    result: Mapped[str] = mapped_column(String)  # admitted|duplicate|invalid|wrong_day|void
    event_day_id: Mapped[Optional[str]] = mapped_column(String, index=True)  # day the gate was assigned to
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CnicClaim(Base):
    """One active claim per (match, CNIC). The unique constraint enforces 'one ticket per CNIC per match'
    atomically, even under concurrent bookings. Rows are deleted when a booking expires/cancels/refunds."""
    __tablename__ = "cnic_claims"
    __table_args__ = (UniqueConstraint("event_id", "cnic_hash"),)
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"), index=True)
    cnic_hash: Mapped[str] = mapped_column(String)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
