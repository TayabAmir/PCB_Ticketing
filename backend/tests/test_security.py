import pytest

from app import ratelimit
from app.config import Settings, settings, validate_for_production

from .test_booking import book


def test_login_rate_limited_per_ip_with_retry_after(client, monkeypatch):
    monkeypatch.setattr(settings, "rate_auth_per_min", 3)
    codes = [client.post("/api/auth/login", json={"email": f"a{i}@example.com", "password": "x"}).status_code for i in range(5)]
    assert codes == [401, 401, 401, 429, 429]
    assert client.post("/api/auth/login", json={"email": "z@example.com", "password": "x"}).headers["Retry-After"]


def test_login_throttled_per_email(client, monkeypatch):
    monkeypatch.setattr(settings, "rate_login_per_email", 3)
    codes = [client.post("/api/auth/login", json={"email": "victim@example.com", "password": f"guess{i}"}).status_code for i in range(5)]
    assert codes == [401, 401, 401, 429, 429]
    # a different email is unaffected
    assert client.post("/api/auth/login", json={"email": "other@example.com", "password": "x"}).status_code == 401


def test_booking_rate_limited_per_user(client, customer_headers, match, monkeypatch):
    monkeypatch.setattr(settings, "rate_booking_per_min", 2)
    codes = [book(client, customer_headers, match["inv"], 1).status_code for _ in range(4)]
    assert codes == [200, 200, 429, 429]


def test_scan_limit_per_operator(client, customer_headers, admin_headers, match, monkeypatch):
    from .test_gates import scan, setup_gate
    h, _ = setup_gate(client, admin_headers, match)
    monkeypatch.setattr(settings, "rate_scan_per_min", 2)
    assert [scan(client, h, "x").status_code for _ in range(3)] == [200, 200, 429]


def test_limiter_fails_open_when_redis_down(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_backend", "redis")
    monkeypatch.setattr(settings, "redis_url", "redis://127.0.0.1:1/0")
    monkeypatch.setattr(ratelimit, "_redis", None)
    assert ratelimit.hit("k", 1, 60) == (True, 0)


def test_forwarded_for_ignored_unless_trusted(client, monkeypatch):
    monkeypatch.setattr(settings, "rate_auth_per_min", 2)
    h = lambda i: {"X-Forwarded-For": f"1.2.3.{i}"}  # spoofing attempt
    codes = [client.post("/api/auth/login", json={"email": f"s{i}@example.com", "password": "x"}, headers=h(i)).status_code for i in range(3)]
    assert codes == [401, 401, 429]


def test_security_headers(client):
    r = client.get("/health")
    assert r.headers["X-Content-Type-Options"] == "nosniff" and r.headers["X-Frame-Options"] == "DENY"


def test_production_refuses_default_secrets():
    with pytest.raises(RuntimeError, match="secrets"):
        validate_for_production(Settings(env="production", payment_provider="safepay", rate_limit_backend="redis"))
    good = "x" * 40
    with pytest.raises(RuntimeError, match="mock"):
        validate_for_production(Settings(env="production", jwt_secret=good, qr_secret=good, webhook_secret=good, cnic_key=good, cnic_hash_key=good,
                                         rate_limit_backend="redis"))
    validate_for_production(Settings(env="production", jwt_secret=good, qr_secret=good, webhook_secret=good, cnic_key=good, cnic_hash_key=good,
                                     payment_provider="safepay", rate_limit_backend="redis"))


def test_admin_cannot_be_self_registered(client):
    r = client.post("/api/auth/register", json={"email": "evil@example.com", "password": "password123", "role": "pcb_admin"})
    t = r.json()["token"]
    assert client.get("/api/me", headers={"Authorization": f"Bearer {t}"}).json()["role"] == "customer"
