"""Publish committed PCB state. Run as a private worker alongside the API."""
import logging
import time

import httpx
from fastapi.encoders import jsonable_encoder
from sqlalchemy import text
from . import routers
from .db import SessionLocal
from .models import Booking, Event, EventDay
from .projections import headers, url

log = logging.getLogger(__name__)


def snapshot(db, kind, entity):
    owner, created, value = "", "", None
    if kind == "booking":
        row = db.get(Booking, entity)
        if row:
            owner, created = row.user_id, row.created_at.isoformat()
            value = routers._with_event(db, [row])[0]
    elif kind == "event":
        event = db.get(Event, entity)
        if event and event.published:
            value = {**routers.sql_event_detail(entity, db), "venue_id": event.venue_id}
    else:
        day = db.get(EventDay, entity)
        if day and db.get(Event, day.event_id).published:
            value = routers.sql_availability(entity, db)
    version = db.scalar(text("select nextval('pcb_snapshot_version')"))
    return jsonable_encoder(dict(kind=kind, id=entity, version=version, value=value, owner=owner, created=created))


def deliver(client, kind, lock, newest):
    with SessionLocal.begin() as db:
        # One publisher per kind. Assign the version after acquiring the lock, since
        # concurrent application transactions can commit out of sequence.
        if not db.scalar(text("select pg_try_advisory_xact_lock(91854, :lock)"), {"lock": lock}):
            return False
        direction = "desc" if newest else "asc"
        first = db.execute(text(f"select entity from pcb_outbox where kind=:kind order by seq {direction} limit 1"),
                           {"kind": kind}).scalar()
        if first is None:
            return False
        params = {"entity": first, "kind": kind}
        # Delete only rows already visible before reading the snapshot. Rollback restores
        # them on failure. Any later committed change remains queued for the next pass.
        db.execute(text("delete from pcb_outbox where kind=:kind and entity=:entity"), params)
        response = client.post(url(kind) + "/changes", headers=headers(), json=snapshot(db, kind, first))
        response.raise_for_status()
        return True


def main():
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    newest = False
    with httpx.Client(timeout=8) as client:
        while True:
            newest = not newest  # Process live sales promptly while also draining older seed data.
            progress = False
            for lock, kind in enumerate(("event", "day", "booking")):
                try:
                    progress = deliver(client, kind, lock, newest) or progress
                except Exception:
                    log.exception("Projection delivery failed for %s", kind)
            if not progress:
                time.sleep(1)


if __name__ == "__main__":
    main()
