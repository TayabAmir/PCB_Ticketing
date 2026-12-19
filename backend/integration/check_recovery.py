"""Two-phase check for a private preview. Stop orders before 'offline', then restart it for 'online'."""
import sys
from pathlib import Path

import httpx
from sqlalchemy import select
from app.config import settings
from app.db import SessionLocal
from app.models import User
from app.projections import headers, url
from .check_services import call, eventually, login


def main():
    phase, = sys.argv[1:]
    assert phase in ("offline", "online")
    marker = Path("/tmp/pcb-recovery-booking")
    fan = login("fan@example.com", settings.demo_seed_password)
    if phase == "offline":
        try:
            httpx.get(url("booking") + "/health/ready", timeout=2).raise_for_status()
        except httpx.HTTPError:
            pass
        else:
            raise RuntimeError("Stop the private Orders container before exercising fallback")
        event = next(e for e in call("GET", "/events") if e["away_team"] == "au")
        day = event["days"][0]["id"]
        inv = next(i for i in call("GET", f"/event-days/{day}/availability") if i["available"] > 0)
        bid = call("POST", "/bookings", fan, {"items": [{"inventory_id": inv["inventory_id"], "quantity": 1}]})["id"]
        assert any(b["id"] == bid for b in call("GET", "/bookings", fan))
        call("POST", f"/bookings/{bid}/cancel", fan)
        marker.write_text(bid)
        print("Orders offline: PCB accepted, displayed and cancelled the reservation.")
    else:
        bid = marker.read_text()
        with SessionLocal() as db:
            uid = db.scalar(select(User.id).where(User.email == "fan@example.com"))
        def caught_up():
            response = httpx.get(url("booking") + f"/users/{uid}/bookings", headers=headers(), timeout=3)
            response.raise_for_status()
            return any(b["id"] == bid and b["status"] == "cancelled" for b in response.json())
        eventually(caught_up)
        marker.unlink()
        print("Restarted Orders recovered the cancelled booking from durable events.")


if __name__ == "__main__":
    main()
