"""Private PCB service reads, with authoritative SQL available during delivery or outages."""
import logging
from urllib.parse import quote

import httpx
from sqlalchemy import text
from .config import settings

log = logging.getLogger(__name__)


def url(kind):
    return settings.orders_url if kind == "booking" else settings.tickets_url


def headers():
    return {"Authorization": f"Bearer {settings.projection_token}"}


def read(db, kind, path, entity=None, owner=None):
    if not settings.projection_reads:
        return None
    query = "select 1 from pcb_outbox where kind=:kind"
    if entity is not None:
        query += " and entity=:entity"
    if owner is not None:
        query += (" and (not exists (select 1 from bookings b where b.id=pcb_outbox.entity) "
                 "or exists (select 1 from bookings b where b.id=pcb_outbox.entity and b.user_id=:owner))")
    if db.scalar(text(query + " limit 1"), {"kind": kind, "entity": entity, "owner": owner}):
        return None
    try:
        response = httpx.get(url(kind) + path, headers=headers(), timeout=1.5)
        response.raise_for_status()
        return response.json()
    except httpx.HTTPError:
        log.warning("Falling back to PostgreSQL for %s reads", kind)
        return None


def resource(path, key, suffix=""):
    return path + quote(key, safe="") + suffix
