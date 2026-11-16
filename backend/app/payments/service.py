from typing import Optional
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import services
from ..models import (Booking, BookingStatus, PaymentStatus, PaymentTransaction,
                      RefundRequest, RefundStatus, Ticket, TicketCategory,
                      TicketStatus, User, WebhookEvent)
from .. import notifications
from .providers import WebhookEventData, get_provider
from sqlalchemy import update


def start_payment(db: Session, booking: Booking, method: Optional[str] = None) -> PaymentTransaction:
    if booking.status != BookingStatus.pending:
        raise HTTPException(409, "Booking is not payable")
    # Reuse an open attempt (idempotent pay button)
    open_tx = db.scalar(select(PaymentTransaction).where(
        PaymentTransaction.booking_id == booking.id,
        PaymentTransaction.status == PaymentStatus.initiated))
    if open_tx:
        if method and open_tx.method != method:  # fan went back and picked another method: open a fresh attempt
            open_tx.status = PaymentStatus.failed
            db.flush()
        else:
            return open_tx
    p = get_provider()
    co = p.create_checkout(booking.id, booking.total_pkr, method)
    tx = PaymentTransaction(booking_id=booking.id, provider=p.name, provider_ref=co.provider_ref,
                            amount_pkr=booking.total_pkr, method=method)
    db.add(tx)
    db.commit()
    tx.checkout_url = co.checkout_url  # transient, for the response
    return tx


def handle_event(db: Session, provider: str, ev: WebhookEventData) -> str:
    """Process a verified webhook event exactly once. Returns outcome string."""
    db.add(WebhookEvent(id=ev.event_id, provider=provider))
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return "duplicate"
    tx = db.scalar(select(PaymentTransaction).where(PaymentTransaction.provider_ref == ev.provider_ref))
    if not tx:
        db.commit()
        return "unknown_payment"
    if ev.status == "paid":
        if tx.status not in (PaymentStatus.initiated, PaymentStatus.failed):
            db.commit()  # repeat/late notification for a payment that is already settled: never overwrite its state
            return "ignored"
        if ev.amount_pkr is not None and ev.amount_pkr != tx.amount_pkr:
            tx.status = PaymentStatus.paid_unfulfilled  # amount mismatch -> manual review
            db.commit()
            return "amount_mismatch"
        booking = db.get(Booking, tx.booking_id)
        db.commit()  # persist dedupe row before confirm (confirm commits itself)
        if services.confirm(db, booking):
            tx.status = PaymentStatus.paid
            outcome = "confirmed"
            _notify_confirmed(db, booking)
        else:
            tx.status = PaymentStatus.paid_unfulfilled  # paid after expiry/cancel -> needs refund
            outcome = "paid_unfulfilled"
        db.commit()
        return outcome
    if ev.status == "failed" and tx.status == PaymentStatus.initiated:
        tx.status = PaymentStatus.failed
        user = db.get(User, db.get(Booking, tx.booking_id).user_id)
        notifications.safe_send(user.email, "Payment failed",
                                "Your payment did not go through. Your seats are held until the reservation expires; you can retry.")
    db.commit()
    return ev.status


def reconcile(db: Session) -> list:
    """Admin report of payments needing attention."""
    rows = db.scalars(select(PaymentTransaction).where(
        PaymentTransaction.status.in_([PaymentStatus.paid_unfulfilled]))).all()
    return [{"id": t.id, "booking_id": t.booking_id, "provider_ref": t.provider_ref,
             "amount_pkr": t.amount_pkr, "status": t.status.value} for t in rows]


def request_refund(db: Session, booking: Booking, reason: str) -> RefundRequest:
    if booking.status != BookingStatus.confirmed:
        raise HTTPException(409, "Only confirmed bookings can be refunded")
    existing = db.scalar(select(RefundRequest).where(
        RefundRequest.booking_id == booking.id, RefundRequest.status == RefundStatus.requested))
    if existing:
        return existing
    r = RefundRequest(booking_id=booking.id, reason=reason)
    db.add(r)
    db.commit()
    return r


def decide_refund(db: Session, refund: RefundRequest, approve: bool) -> RefundRequest:
    if refund.status != RefundStatus.requested:
        raise HTTPException(409, "Refund already decided")
    if not approve:
        refund.status = RefundStatus.rejected
        db.commit()
        return refund
    booking = db.get(Booking, refund.booking_id)
    tx = db.scalar(select(PaymentTransaction).where(
        PaymentTransaction.booking_id == booking.id, PaymentTransaction.status == PaymentStatus.paid))
    if not tx:
        raise HTTPException(409, "No paid transaction to refund")
    redeemed = db.scalar(select(Ticket).where(Ticket.booking_id == booking.id,
                                              Ticket.status == TicketStatus.redeemed))
    if redeemed:  # checked BEFORE any money moves
        raise HTTPException(409, "Booking has redeemed tickets; cannot refund")
    # Claim the refund atomically first so a double-click can't refund twice.
    claimed = db.execute(update(RefundRequest).where(
        RefundRequest.id == refund.id, RefundRequest.status == RefundStatus.requested
    ).values(status=RefundStatus.approved)).rowcount
    if claimed != 1:
        db.rollback()
        raise HTTPException(409, "Refund already decided")
    if not get_provider().refund(tx.provider_ref, tx.amount_pkr):
        db.rollback()
        raise HTTPException(502, "Provider refund failed")
    db.execute(update(Ticket).where(Ticket.booking_id == booking.id).values(status=TicketStatus.void))
    tx.status = PaymentStatus.refunded
    booking.status = BookingStatus.refunded
    services.release_cnic(db, booking.id)
    services.release_seats(db, booking.id)  # the seats can be sold again
    for it in booking.items:  # return seats to inventory
        db.execute(update(TicketCategory).where(TicketCategory.id == it.inventory_id)
                   .values(sold=TicketCategory.sold - it.quantity))
    db.commit()
    return refund


def refund_unfulfilled(db: Session, tx: PaymentTransaction) -> PaymentTransaction:
    """Refund money received for a booking that could not be confirmed (paid after expiry, amount mismatch)."""
    if tx.status != PaymentStatus.paid_unfulfilled:
        raise HTTPException(409, "Only unfulfilled payments can be refunded this way")
    claimed = db.execute(update(PaymentTransaction).where(
        PaymentTransaction.id == tx.id, PaymentTransaction.status == PaymentStatus.paid_unfulfilled
    ).values(status=PaymentStatus.refunded)).rowcount
    if claimed != 1:
        db.rollback()
        raise HTTPException(409, "Payment already handled")
    if not get_provider().refund(tx.provider_ref, tx.amount_pkr):
        db.rollback()
        raise HTTPException(502, "Provider refund failed")
    db.commit()
    return tx


def _notify_confirmed(db: Session, booking: Booking):
    from ..config import settings
    if settings.email_async:  # production: building the PDF and sending the email happen on the Celery worker
        try:
            from ..tasks import send_ticket_email_task
            send_ticket_email_task.apply_async((booking.id,), retry=False)
            return
        except Exception:  # noqa: BLE001  broker unreachable: fall back to doing it here
            pass
    from ..tickets import pdf_filename, ticket_pdf
    user = db.get(User, booking.user_id)
    pdf = ticket_pdf(db, booking)
    notifications.safe_send(
        user.email, "Your PCB tickets are confirmed",
        f"Payment received for booking {booking.id}. Your tickets (with QR codes) are attached "
        f"and available in your account.", [(pdf_filename(db, booking), pdf, "pdf")])
