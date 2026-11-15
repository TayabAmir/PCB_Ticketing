from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import services
from ..db import get_db
from ..models import Booking, RefundRequest, Role, User
from ..config import settings
from ..ratelimit import by_ip, check
import uuid

from ..models import PaymentTransaction
from ..security import current_user, require_roles
from . import service
from .providers import InvalidSignature, WebhookEventData, enabled_methods, get_provider

router = APIRouter()
admin = require_roles(Role.pcb_admin, Role.sysadmin)


@router.get("/payment-methods", dependencies=[by_ip("public", "rate_public_per_min")])
def payment_methods():
    """Payment methods the fan can choose from (set by PAYMENT_METHODS)."""
    return enabled_methods()


class PayIn(BaseModel):
    method: Optional[str] = None


@router.post("/bookings/{booking_id}/pay")
def pay(booking_id: str, body: Optional[PayIn] = None, db: Session = Depends(get_db), u: User = Depends(current_user)):
    check(f"pay:{u.id}", settings.rate_booking_per_min)
    b = db.get(Booking, booking_id)
    if not b or b.user_id != u.id:
        raise HTTPException(404, "Booking not found")
    method = body.method if body else None
    if method and method not in {m["code"] for m in enabled_methods()}:
        raise HTTPException(422, "That payment method is not available")
    tx = service.start_payment(db, b, method)
    return {"payment_id": tx.id, "provider": tx.provider, "method": tx.method, "provider_ref": tx.provider_ref,
            "checkout_url": getattr(tx, "checkout_url", None)}


@router.post("/webhooks/payments", dependencies=[by_ip("webhook", "rate_webhook_per_min")])
async def webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    p = get_provider()
    try:
        ev = p.verify_webhook(body, {k.lower(): v for k, v in request.headers.items()})
    except InvalidSignature:
        raise HTTPException(401, "Bad signature")
    return {"outcome": service.handle_event(db, p.name, ev)}


@router.get("/admin/payments/reconcile")
def reconcile(db: Session = Depends(get_db), a: User = Depends(admin)):
    return service.reconcile(db)


@router.post("/admin/payments/{payment_id}/refund")
def refund_unfulfilled(payment_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    tx = db.get(PaymentTransaction, payment_id)
    if not tx:
        raise HTTPException(404, "Payment not found")
    service.refund_unfulfilled(db, tx)
    services.audit(db, a.id, "payment.refund_unfulfilled", payment_id)
    db.commit()
    return {"status": "refunded"}


@router.post("/bookings/{booking_id}/refund-request")
def refund_request(booking_id: str, reason: str = "", db: Session = Depends(get_db),
                   u: User = Depends(current_user)):
    b = db.get(Booking, booking_id)
    if not b or b.user_id != u.id:
        raise HTTPException(404, "Booking not found")
    r = service.request_refund(db, b, reason)
    return {"id": r.id, "status": r.status.value}


@router.get("/admin/refunds")
def list_refunds(event_id: Optional[str] = None, db: Session = Depends(get_db), a: User = Depends(admin)):
    q = select(RefundRequest)
    if event_id:
        from ..reports import _event_bookings
        q = q.where(RefundRequest.booking_id.in_(_event_bookings(event_id)))
    return [{"id": r.id, "booking_id": r.booking_id, "reason": r.reason, "status": r.status.value}
            for r in db.scalars(q.order_by(RefundRequest.created_at.desc()))]


@router.post("/admin/refunds/{refund_id}/decision")
def decide(refund_id: str, approve: bool, db: Session = Depends(get_db), a: User = Depends(admin)):
    r = db.get(RefundRequest, refund_id)
    if not r:
        raise HTTPException(404, "Refund not found")
    r = service.decide_refund(db, r, approve)
    services.audit(db, a.id, "refund.decision", f"{refund_id}={approve}")
    db.commit()
    return {"status": r.status.value}


@router.post("/dev/mock-pay/{provider_ref}")
def mock_pay(provider_ref: str, status: str = "paid", db: Session = Depends(get_db)):
    """Stand-in for the provider's hosted checkout page. Only exists with the mock provider outside production, or in demo mode;
    it feeds the same event handler the signed webhook uses."""
    if (settings.env == "production" and not settings.demo_mode) or settings.payment_provider != "mock":
        raise HTTPException(404, "Not found")
    if status not in ("paid", "failed"):
        raise HTTPException(422, "status must be paid or failed")
    tx = db.scalar(select(PaymentTransaction).where(PaymentTransaction.provider_ref == provider_ref))
    if not tx:
        raise HTTPException(404, "Unknown payment")
    out = service.handle_event(db, "mock", WebhookEventData(uuid.uuid4().hex, provider_ref, status, tx.amount_pkr))
    return {"outcome": out, "booking_id": tx.booking_id}
