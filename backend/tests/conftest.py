import os
import tempfile

_f = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["ENV"] = "dev"
os.environ["DEMO_MODE"] = "false"
os.environ["OFFLINE_MANIFEST_ENABLED"] = "true"
os.environ["EMAIL_BACKEND"] = "memory"
os.environ["RATE_LIMIT_BACKEND"] = "memory"
for _k in ("RATE_AUTH_PER_MIN", "RATE_LOGIN_PER_EMAIL", "RATE_BOOKING_PER_MIN", "RATE_SCAN_PER_MIN",
           "RATE_WEBHOOK_PER_MIN", "RATE_PUBLIC_PER_MIN"):
    os.environ[_k] = "100000"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_f}")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Role, User  # noqa: E402
from app.security import hash_password  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    engine.dispose()  # drop pooled conns holding prepared stmts for the old schema
    from app import notifications
    notifications.outbox.clear()
    from app import ratelimit
    ratelimit.reset()
    yield


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def admin_headers(client):
    with SessionLocal() as db:
        db.add(User(email="admin@example.com", password_hash=hash_password("password123"),
                    role=Role.pcb_admin))
        db.commit()
    t = client.post("/api/auth/login", json={"email": "admin@example.com", "password": "password123"}).json()["token"]
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def customer_headers(client):
    t = client.post("/api/auth/register", json={"email": "fan@example.com", "password": "password123"}).json()["token"]
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def match(client, admin_headers):
    v = client.post("/api/admin/venues", json={"name": "Gaddafi Stadium", "city": "Lahore"}, headers=admin_headers).json()["id"]
    enc = client.post(f"/api/admin/venues/{v}/enclosures", json={"name": "Premium", "capacity": 5}, headers=admin_headers).json()["id"]
    ev = client.post("/api/admin/events", json={"venue_id": v, "name": "PAK v IND",
                     "day_starts_at": ["2027-03-01T10:00:00Z"], "sale_opens_at": "2020-01-01T00:00:00Z"}, headers=admin_headers).json()
    inv = client.post("/api/admin/inventory", json={"event_day_id": ev["day_ids"][0], "enclosure_id": enc,
                      "price_pkr": 5000, "capacity": 5}, headers=admin_headers).json()["id"]
    client.post(f"/api/admin/events/{ev['id']}/publish", headers=admin_headers)
    return {"venue": v, "inv": inv, "day": ev["day_ids"][0]}
