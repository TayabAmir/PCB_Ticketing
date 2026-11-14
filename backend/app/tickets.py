import io
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Response
from reportlab.lib.pagesizes import A5
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import pii, qr
from .db import get_db
from .models import (Booking, Enclosure, Event, EventDay, Ticket, TicketCategory,
                     User, Venue)
from .security import current_user

router = APIRouter()


def _details(db: Session, t: Ticket) -> dict:
    inv = db.get(TicketCategory, t.inventory_id)
    enc = db.get(Enclosure, inv.enclosure_id)
    day = db.get(EventDay, t.event_day_id)
    ev = db.get(Event, day.event_id)
    b = db.get(Booking, t.booking_id)
    return {"holder_name": b.buyer_name, "cnic": pii.decrypt_formatted(b.cnic_encrypted) if ev.requires_cnic else None,
            "requires_cnic": ev.requires_cnic, "gate_number": enc.gate_number, "id": t.id, "status": t.status.value, "booking_id": t.booking_id,
            "event": ev.name, "match_category": ev.category, "home_team": ev.home_team, "away_team": ev.away_team, "venue": db.get(Venue, ev.venue_id).name,
            "starts_at": day.starts_at, "enclosure": enc.name,
            "category": inv.category_name, "qr_token": qr.make_token(t.id)}


LOGO = Path(__file__).parent / "assets" / "pcb-logo.png"

def ticket_pdf(db: Session, booking: Booking) -> bytes:
    tickets = db.scalars(select(Ticket).where(Ticket.booking_id == booking.id)).all()
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A5)
    w, h = A5
    for t in tickets:
        d = _details(db, t)
        if LOGO.exists():
            c.drawImage(str(LOGO), w - 100, h - 90, 60, 60, mask="auto")
        c.setFont("Helvetica-Bold", 18)
        c.drawString(40, h - 60, d["event"])
        c.setFont("Helvetica", 12)
        for i, line in enumerate([d["venue"], f"{d['starts_at']:%a %d %b %Y, %H:%M}",
                                  f"Enclosure: {d['enclosure']} ({d['category']})",
                                  f"Ticket: {t.id}"] + ([f"Holder: {d['holder_name']}"] if d["holder_name"] else [])
                                 + ([f"CNIC: {d['cnic']}"] if d["cnic"] else [])):
            c.drawString(40, h - 90 - i * 18, line)
        c.drawImage(ImageReader(io.BytesIO(qr.qr_png(d["qr_token"]))), 40, 60, 200, 200)
        c.showPage()
    c.save()
    return buf.getvalue()


def _own_ticket(db, ticket_id, user) -> Ticket:
    t = db.get(Ticket, ticket_id)
    b = db.get(Booking, t.booking_id) if t else None
    if not t or b.user_id != user.id:
        raise HTTPException(404, "Ticket not found")
    return t


@router.get("/tickets")
def my_tickets(db: Session = Depends(get_db), u: User = Depends(current_user)):
    rows = db.scalars(select(Ticket).join(Booking, Booking.id == Ticket.booking_id)
                      .where(Booking.user_id == u.id)).all()
    return [_details(db, t) for t in rows]


@router.get("/tickets/{ticket_id}/qr.png")
def ticket_qr(ticket_id: str, db: Session = Depends(get_db), u: User = Depends(current_user)):
    t = _own_ticket(db, ticket_id, u)
    return Response(qr.qr_png(qr.make_token(t.id)), media_type="image/png")


@router.get("/bookings/{booking_id}/tickets.pdf")
def booking_pdf(booking_id: str, db: Session = Depends(get_db), u: User = Depends(current_user)):
    b = db.get(Booking, booking_id)
    if not b or b.user_id != u.id or b.status.value != "confirmed":
        raise HTTPException(404, "No tickets for this booking")
    return Response(ticket_pdf(db, b), media_type="application/pdf")
