from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import pii, qr, seating, services
from .db import get_db
from .models import (Booking, Event, EventDay, Gate, GateAssignment, Role, ScanLog, Ticket,
                     TicketRedemption, TicketStatus, User, Venue, now)
from .config import settings
from .ratelimit import check
from .security import current_user, hash_password, require_roles

router = APIRouter()
ONLINE_SECONDS = 60
admin = require_roles(Role.pcb_admin, Role.sysadmin)
operator = require_roles(Role.gate_operator)


# ---------- admin: gates & operators ----------
class GateIn(BaseModel):
    venue_id: str
    name: str
    number: Optional[int] = None


class OperatorIn(BaseModel):
    email: str
    password: str
    full_name: str = ""


class AssignIn(BaseModel):
    user_id: str
    gate_id: str
    event_day_id: str


@router.post("/admin/gates")
def create_gate(b: GateIn, db: Session = Depends(get_db), a: User = Depends(admin)):
    if not db.get(Venue, b.venue_id):
        raise HTTPException(404, "Venue not found")
    g = Gate(venue_id=b.venue_id, name=b.name, number=b.number)
    db.add(g)
    services.audit(db, a.id, "gate.create", b.name)
    db.commit()
    return {"id": g.id}


@router.post("/admin/operators")
def create_operator(b: OperatorIn, db: Session = Depends(get_db), a: User = Depends(admin)):
    if len(b.password) < 8:
        raise HTTPException(422, "Password must be at least 8 characters")
    if db.scalar(select(User).where(User.email == b.email.lower())):
        raise HTTPException(409, "Email already registered")
    u = User(email=b.email.lower(), password_hash=hash_password(b.password),
             full_name=b.full_name, role=Role.gate_operator)
    db.add(u)
    services.audit(db, a.id, "operator.create", b.email)
    db.commit()
    return {"id": u.id}


@router.put("/admin/gate-assignments")
def assign(b: AssignIn, db: Session = Depends(get_db), a: User = Depends(admin)):
    u, g, d = db.get(User, b.user_id), db.get(Gate, b.gate_id), db.get(EventDay, b.event_day_id)
    if not (u and u.role == Role.gate_operator and g and d):
        raise HTTPException(404, "Operator, gate or match day not found")
    if g.venue_id != db.get(Event, d.event_id).venue_id:
        raise HTTPException(422, "Gate belongs to another venue")
    db.merge(GateAssignment(user_id=b.user_id, gate_id=b.gate_id, event_day_id=b.event_day_id))
    services.audit(db, a.id, "gate.assign", f"{b.user_id}->{b.gate_id}/{b.event_day_id}")
    db.commit()
    return {"ok": True}


@router.get("/admin/gates")
def list_gates(db: Session = Depends(get_db), a: User = Depends(admin)):
    t = now()
    out = []
    for g in db.scalars(select(Gate).order_by(Gate.number, Gate.name)):
        ls = g.last_seen_at
        if ls is not None and ls.tzinfo is None:
            ls = ls.replace(tzinfo=t.tzinfo)
        out.append({"id": g.id, "venue_id": g.venue_id, "number": g.number, "name": g.name,
                    "online": bool(ls and (t - ls).total_seconds() <= ONLINE_SECONDS)})
    return out


@router.get("/admin/operators")
def list_operators(db: Session = Depends(get_db), a: User = Depends(admin)):
    ops = db.scalars(select(User).where(User.role == Role.gate_operator).order_by(User.email)).all()
    asg = {x.user_id: x for x in db.scalars(select(GateAssignment))}
    return [{"id": u.id, "email": u.email, "full_name": u.full_name,
             "gate_id": asg[u.id].gate_id if u.id in asg else None,
             "event_day_id": asg[u.id].event_day_id if u.id in asg else None} for u in ops]


@router.delete("/admin/gate-assignments/{user_id}")
def unassign(user_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    row = db.get(GateAssignment, user_id)
    if not row:
        raise HTTPException(404, "Operator has no assignment")
    db.delete(row)
    services.audit(db, a.id, "gate.unassign", user_id)
    db.commit()
    return {"ok": True}


# ---------- scanning ----------
def _assignment(db: Session, user: User) -> GateAssignment:
    a = db.scalar(select(GateAssignment).join(Gate).join(EventDay, EventDay.id == GateAssignment.event_day_id)
                  .join(Event, Event.id == EventDay.event_id).where(
                      GateAssignment.user_id == user.id, Gate.venue_id == Event.venue_id))
    if not a:
        raise HTTPException(409, "No gate assigned to this operator")
    return a


def _log(db, ticket_id, a: GateAssignment, result):
    db.add(ScanLog(ticket_id=ticket_id, gate_id=a.gate_id, operator_id=a.user_id, result=result,
                   event_day_id=a.event_day_id))


def _holder(db: Session, t: Ticket) -> dict:
    """Name (and CNIC for ID-verified matches) so the operator can compare with the person's ID card."""
    b = db.get(Booking, t.booking_id)
    ev = db.get(Event, db.get(EventDay, t.event_day_id).event_id)
    return {"holder_name": b.buyer_name or None, "requires_cnic": ev.requires_cnic, "seat_label": seating.label(t.seat) or None,
            "cnic": pii.decrypt_formatted(b.cnic_encrypted) if ev.requires_cnic else None}


def redeem(db: Session, a: GateAssignment, token: str, offline: bool = False,
           scanned_at: Optional[datetime] = None) -> dict:
    tid = qr.verify_token(token)
    if not tid:
        _log(db, None, a, "invalid")
        db.commit()
        return {"result": "invalid", "message": "Not a valid ticket"}
    t = db.get(Ticket, tid)
    if not t:
        _log(db, tid, a, "invalid")
        db.commit()
        return {"result": "invalid", "message": "Unknown ticket"}
    if t.status == TicketStatus.void:
        _log(db, tid, a, "void")
        db.commit()
        return {"result": "void", "message": "Ticket was cancelled/refunded"}
    if t.event_day_id != a.event_day_id:
        _log(db, tid, a, "wrong_day")
        db.commit()
        return {"result": "wrong_day", "message": "Ticket is for a different match day"}
    # Atomic single-use: only one concurrent scan can flip issued -> redeemed.
    ts = scanned_at or now()
    won = db.execute(update(Ticket).where(Ticket.id == tid, Ticket.status == TicketStatus.issued)
                     .values(status=TicketStatus.redeemed, redeemed_at=ts)).rowcount
    if won != 1:
        db.rollback()
        first = db.get(TicketRedemption, tid)
        _log(db, tid, a, "duplicate")
        db.commit()
        return {"result": "duplicate", "message": "Ticket already used",
                "first_entry_at": first.redeemed_at if first else t.redeemed_at,
                "first_gate_id": first.gate_id if first else None, **_holder(db, t)}
    try:
        db.add(TicketRedemption(ticket_id=tid, gate_id=a.gate_id, operator_id=a.user_id,
                                redeemed_at=ts, offline=offline))
        _log(db, tid, a, "admitted")
        db.commit()
    except IntegrityError:
        db.rollback()
        return {"result": "duplicate", "message": "Ticket already used"}
    return {"result": "admitted", "ticket_id": tid, **_holder(db, t)}


class ScanIn(BaseModel):
    token: str


@router.post("/gate/scan")
def scan(b: ScanIn, db: Session = Depends(get_db), u: User = Depends(operator)):
    check(f"scan:{u.id}", settings.rate_scan_per_min)
    return redeem(db, _assignment(db, u), b.token)


def _touch(db: Session, gate_id: str):
    db.execute(update(Gate).where(Gate.id == gate_id).values(last_seen_at=now()))
    db.commit()


@router.get("/gate/me")
def my_gate(db: Session = Depends(get_db), u: User = Depends(operator)):
    a = _assignment(db, u)
    _touch(db, a.gate_id)
    g = db.get(Gate, a.gate_id)
    day = db.get(EventDay, a.event_day_id)
    ev = db.get(Event, day.event_id)
    return {"gate_id": g.id, "gate": g.name, "gate_number": g.number, "event_day_id": a.event_day_id,
            "event": ev.name, "starts_at": day.starts_at, "requires_cnic": ev.requires_cnic,
            "entered": db.scalar(select(func.count()).select_from(TicketRedemption)
                                 .where(TicketRedemption.gate_id == g.id))}


@router.post("/gate/ping")
def ping(db: Session = Depends(get_db), u: User = Depends(operator)):
    """Scanner heartbeat (the Live tab shows gates seen in the last 60s as online)."""
    _touch(db, _assignment(db, u).gate_id)
    return {"ok": True}


@router.get("/gate/history")
def history(limit: int = 50, db: Session = Depends(get_db), u: User = Depends(operator)):
    a = _assignment(db, u)
    rows = db.scalars(select(ScanLog).where(ScanLog.gate_id == a.gate_id)
                      .order_by(ScanLog.created_at.desc()).limit(min(limit, 500))).all()
    return [{"ticket_id": r.ticket_id, "result": r.result, "at": r.created_at} for r in rows]


# ---------- offline contingency (best effort) ----------
@router.get("/gate/manifest")
def manifest(db: Session = Depends(get_db), u: User = Depends(operator)):
    """Valid, unredeemed ticket tokens for this gate's match day, for offline checking on the device."""
    if not settings.offline_manifest_enabled:
        raise HTTPException(404, "Offline scanning is not enabled")
    a = _assignment(db, u)
    services.audit(db, u.id, "gate.manifest_download", a.event_day_id)
    db.commit()
    ids = db.scalars(select(Ticket.id).where(Ticket.event_day_id == a.event_day_id,
                                             Ticket.status == TicketStatus.issued)).all()
    return {"event_day_id": a.event_day_id, "generated_at": now(),
            "tokens": [qr.make_token(i) for i in ids]}


class OfflineScan(BaseModel):
    token: str
    scanned_at: datetime


class SyncIn(BaseModel):
    scans: list[OfflineScan]


@router.post("/gate/sync")
def sync(b: SyncIn, db: Session = Depends(get_db), u: User = Depends(operator)):
    """Apply scans made offline, oldest first. Conflicts (ticket used elsewhere meanwhile) are reported."""
    a = _assignment(db, u)
    out = [dict(redeem(db, a, s.token, offline=True, scanned_at=s.scanned_at), token=s.token)
           for s in sorted(b.scans, key=lambda s: s.scanned_at)]
    return {"results": out}


# ---------- attendance ----------
@router.get("/admin/attendance")
def attendance(event_day_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    issued = db.scalar(select(func.count()).select_from(Ticket).where(
        Ticket.event_day_id == event_day_id, Ticket.status != TicketStatus.void))
    per_gate = db.execute(
        select(TicketRedemption.gate_id, func.count())
        .join(Ticket, Ticket.id == TicketRedemption.ticket_id)
        .where(Ticket.event_day_id == event_day_id)
        .group_by(TicketRedemption.gate_id)).all()
    attended = sum(n for _, n in per_gate)
    return {"tickets_valid": issued, "attended": attended,
            "per_gate": [{"gate_id": g, "count": n} for g, n in per_gate]}


# ---------- live matchday feed ----------


@router.get("/admin/live")
def live(event_day_id: str, db: Session = Depends(get_db), a: User = Depends(admin)):
    from datetime import timedelta
    t = now()
    valid = db.scalar(select(func.count()).select_from(Ticket).where(
        Ticket.event_day_id == event_day_id, Ticket.status != TicketStatus.void)) or 0
    entered_q = (select(TicketRedemption.gate_id, func.count()).join(Ticket, Ticket.id == TicketRedemption.ticket_id)
                 .where(Ticket.event_day_id == event_day_id).group_by(TicketRedemption.gate_id))
    per_gate = dict(db.execute(entered_q).all())
    since = t - timedelta(minutes=5)
    last5 = db.scalar(select(func.count()).select_from(TicketRedemption)
                      .join(Ticket, Ticket.id == TicketRedemption.ticket_id)
                      .where(Ticket.event_day_id == event_day_id, TicketRedemption.redeemed_at >= since)) or 0
    day = db.get(EventDay, event_day_id)
    if not day:
        raise HTTPException(404, "Match day not found")
    ev = db.get(Event, day.event_id)
    day_gate_ids = set(db.scalars(select(GateAssignment.gate_id).join(Gate).where(
        GateAssignment.event_day_id == event_day_id, Gate.venue_id == ev.venue_id)))
    if settings.demo_mode:  # sample gate staff stay "online" so the demo dashboard looks alive
        demo_gates = select(GateAssignment.gate_id).join(User, User.id == GateAssignment.user_id).where(
            GateAssignment.event_day_id == event_day_id, User.email.like("operator%@example.com"))
        db.execute(update(Gate).where(Gate.id.in_(demo_gates)).values(last_seen_at=t))
        db.commit()
    gates = db.scalars(select(Gate).where(Gate.venue_id == ev.venue_id)
                       .order_by(Gate.number, Gate.name)).all()
    def online(g):
        ls = g.last_seen_at
        if ls is not None and ls.tzinfo is None:
            ls = ls.replace(tzinfo=t.tzinfo)
        return bool(ls and (t - ls).total_seconds() <= ONLINE_SECONDS)
    rej = dict(db.execute(select(ScanLog.result, func.count()).join(Gate, Gate.id == ScanLog.gate_id)
                          .where(ScanLog.event_day_id == event_day_id, ScanLog.result != "admitted")
                          .group_by(ScanLog.result)).all())
    rows = db.execute(
        select(ScanLog, Gate.number, Gate.name).join(Gate, Gate.id == ScanLog.gate_id)
        .where(ScanLog.event_day_id == event_day_id).order_by(ScanLog.created_at.desc()).limit(15)).all()
    recent = []
    for s, num, gname in rows:
        holder = None
        if s.ticket_id:
            tk = db.get(Ticket, s.ticket_id)
            if tk:
                holder = db.get(Booking, tk.booking_id).buyer_name or None
        recent.append({"at": s.created_at, "gate": num or gname, "result": s.result, "holder": holder})
    entered = sum(per_gate.values())
    return {"valid_tickets": valid, "inside": entered, "entry_per_min": round(last5 / 5, 1),
            "rejected": sum(rej.values()), "rejected_by_type": rej,
            "gates_online": sum(1 for g in gates if g.id in day_gate_ids and online(g)),
            "gates_staffed": len(day_gate_ids),
            "gates": [{"id": g.id, "number": g.number, "name": g.name, "entered": per_gate.get(g.id, 0),
                       "online": online(g), "staffed": g.id in day_gate_ids} for g in gates],
            "recent": recent}
