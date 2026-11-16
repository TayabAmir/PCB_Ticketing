import io
import re
from datetime import timedelta, timezone
from pathlib import Path
from urllib.parse import quote
from fastapi import APIRouter, Depends, HTTPException, Response
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A5
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import pii, qr, seating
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
            "starts_at": day.starts_at, "enclosure": enc.name, "seat": t.seat, "seat_label": seating.label(t.seat),
            "category": inv.category_name, "qr_token": qr.make_token(t.id)}


ASSETS = Path(__file__).parent / "assets"
LOGO = ASSETS / "pcb-logo.png"
PKT = timezone(timedelta(hours=5))  # Pakistan has no DST
GREEN, DARK, SOFT, GREY = HexColor("#01411C"), HexColor("#16281d"), HexColor("#EAF3EC"), HexColor("#6b756e")
TEAM_NAMES = {"pk": "Pakistan", "in": "India", "gb-eng": "England", "au": "Australia", "za": "South Africa",
              "nz": "New Zealand", "lk": "Sri Lanka", "bd": "Bangladesh", "af": "Afghanistan", "zw": "Zimbabwe",
              "ie": "Ireland", "ae": "UAE", "nl": "Netherlands", "np": "Nepal", "om": "Oman", "us": "USA",
              "gb-sct": "Scotland"}


def _t12(dt) -> str:
    """12-hour clock, e.g. '7:00 pm'."""
    return dt.strftime("%I:%M %p").lstrip("0").lower()


def _flag(c, code, x, y, w, h):
    f = ASSETS / "flags" / f"{code}.png"
    if f.exists():
        c.drawImage(str(f), x, y, w, h, mask="auto")
        c.setStrokeColor(white)
        c.setLineWidth(0.4)
        c.rect(x, y, w, h, stroke=1, fill=0)


def _teams_row(c, d, cx, y, max_w):
    """Home name [flag] v [flag] away name, centred, shrinking the font for long names."""
    sfx = " WOMEN" if d["match_category"] == "women" else ""
    home = (TEAM_NAMES.get(d["home_team"], "") + sfx).upper()
    away = (TEAM_NAMES.get(d["away_team"], "") + sfx).upper()
    fw, fh, gap = 34, 25.5, 7
    size = 17
    while size > 9 and (stringWidth(home, "Helvetica-Bold", size) + stringWidth(away, "Helvetica-Bold", size)
                        + 2 * (fw + gap) + 30) > max_w:
        size -= 1
    wh, wa = stringWidth(home, "Helvetica-Bold", size), stringWidth(away, "Helvetica-Bold", size)
    total = wh + gap + fw + 30 + fw + gap + wa
    x = cx - total / 2
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", size)
    c.drawString(x, y + 7, home)
    _flag(c, d["home_team"], x + wh + gap, y, fw, fh)
    c.setFont("Helvetica", 10)
    c.drawCentredString(x + wh + gap + fw + 15, y + 8, "v")
    _flag(c, d["away_team"], x + wh + gap + fw + 30, y, fw, fh)
    c.setFont("Helvetica-Bold", size)
    c.drawString(x + wh + gap + fw + 30 + fw + gap, y + 7, away)


def _label_value(c, x, y, label, value):
    c.setFillColor(GREY)
    c.setFont("Helvetica", 7.5)
    c.drawString(x, y + 14, label)
    c.setFillColor(DARK)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(x, y, value[:34])


def _draw_ticket(c, d, n, total, w, h, city):
    # header band
    c.setFillColor(GREEN)
    c.rect(0, h - 172, w, 172, stroke=0, fill=1)
    if LOGO.exists():
        c.drawImage(str(LOGO), 26, h - 78, 52, 52, mask="auto")
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(88, h - 47, "PAKISTAN CRICKET BOARD")
    c.setFont("Helvetica", 8)
    c.drawString(88, h - 60, "OFFICIAL MATCH TICKET")
    if d["home_team"] and d["away_team"]:
        _teams_row(c, d, w / 2, h - 118, w - 40)
        sub = d["event"].split(" \u00b7 ", 1)[1] if " \u00b7 " in d["event"] else ""
        sub = (sub + " \u00b7 " if sub else "") + ("Women" if d["match_category"] == "women" else "Men")
    else:
        c.setFont("Helvetica-Bold", 15)
        c.drawCentredString(w / 2, h - 112, d["event"][:46])
        sub = ""
    if sub:
        c.setFont("Helvetica", 10)
        c.drawCentredString(w / 2, h - 138, sub)
    c.setFont("Helvetica-Bold", 10)
    when = d["starts_at"].astimezone(PKT)
    c.drawCentredString(w / 2, h - 156, f"{when:%a %d %b %Y} \u00b7 {_t12(when)} PKT \u00b7 {d['venue']}{', ' + city if city else ''}")
    # details grid
    y = h - 210
    _label_value(c, 36, y, "STAND", d["enclosure"])
    _label_value(c, 222, y, "ENCLOSURE", d["category"])
    _label_value(c, 36, y - 44, "GATE", f"Gate {d['gate_number']}" if d["gate_number"] else "Main Pavilion")
    _label_value(c, 222, y - 44, "TICKET", f"{n} of {total}")
    if d["seat"]:  # assigned seat: block, row and seat in a highlighted strip
        sy = y - 100
        c.setFillColor(HexColor("#d8e5dc"))
        c.roundRect(28, sy - 8, w - 56, 40, 6, stroke=0, fill=1)
        for x, lab, val in zip((40, 160, 280), ("BLOCK", "ROW", "SEAT"), d["seat"].split("-")):
            c.setFillColor(GREY)
            c.setFont("Helvetica", 7.5)
            c.drawString(x, sy + 20, lab)
            c.setFillColor(GREEN)
            c.setFont("Helvetica-Bold", 15)
            c.drawString(x, sy + 2, val)
        y -= 60
    # holder box
    by = y - 112
    c.setFillColor(SOFT)
    c.roundRect(28, by, w - 56, 54, 6, stroke=0, fill=1)
    c.setFillColor(GREY)
    c.setFont("Helvetica", 7.5)
    c.drawString(40, by + 40, "TICKET HOLDER" if d["requires_cnic"] else "BOOKED BY")
    c.setFillColor(DARK)
    c.setFont("Helvetica-Bold", 13)
    c.drawString(40, by + 24, (d["holder_name"] or "")[:40])
    if d["cnic"]:
        c.setFont("Helvetica", 9.5)
        c.drawString(40, by + 9, f"CNIC  {d['cnic']}")
    # tear line
    ty = by - 18
    c.setStrokeColor(HexColor("#b9cfc0"))
    c.setDash(3, 3)
    c.setLineWidth(0.8)
    c.line(24, ty, w - 24, ty)
    c.setDash()
    # QR
    qs = 150 if not d["seat"] else 132
    c.drawImage(ImageReader(io.BytesIO(qr.qr_png(d["qr_token"]))), (w - qs) / 2, ty - qs - 12, qs, qs)
    c.setFillColor(GREY)
    c.setFont("Helvetica", 8)
    c.drawCentredString(w / 2, ty - qs - 24, d["id"][:8].upper())
    c.setFont("Helvetica", 7.5)
    note = ("Bring the CNIC shown above. It is checked at the gate. " if d["requires_cnic"] else "") + \
           "Valid for one entry only."
    c.drawCentredString(w / 2, 22, note)


def pdf_filename(db: Session, booking: Booking) -> str:
    """'<Buyer name> - <Match>.pdf', safe for file systems."""
    t = db.scalar(select(Ticket).where(Ticket.booking_id == booking.id))
    match = _details(db, t)["event"] if t else ""
    buyer = booking.buyer_name or db.get(User, booking.user_id).full_name or "Tickets"
    name = re.sub(r"[\\/:*?\"<>|\r\n]+", " ", f"{buyer} - {match}" if match else buyer)
    return re.sub(r"\s+", " ", name).strip()[:120] + ".pdf"


def ticket_pdf(db: Session, booking: Booking) -> bytes:
    tickets = db.scalars(select(Ticket).where(Ticket.booking_id == booking.id).order_by(Ticket.created_at, Ticket.seat, Ticket.id)).all()
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A5)
    w, h = A5
    c.setTitle(pdf_filename(db, booking)[:-4])
    for i, t in enumerate(tickets, 1):
        d = _details(db, t)
        ev = db.get(Event, db.get(EventDay, t.event_day_id).event_id)
        city = db.get(Venue, ev.venue_id).city
        _draw_ticket(c, d, i, len(tickets), w, h, city)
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
                      .where(Booking.user_id == u.id).order_by(Ticket.created_at, Ticket.seat, Ticket.id)).all()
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
    name = pdf_filename(db, b)
    ascii_name = name.encode("ascii", "ignore").decode().strip() or "tickets.pdf"
    return Response(ticket_pdf(db, b), media_type="application/pdf", headers={
        "Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}"})
