"""Fixed-window rate limiting. Redis in production (shared across workers); memory for tests/dev.
Fails OPEN if Redis is unreachable so an outage can't take down ticket sales/gate entry."""
import logging
import threading
import time
from typing import Optional, Tuple

from fastapi import Depends, HTTPException, Request

from .config import settings

log = logging.getLogger("ratelimit")
_mem: dict = {}
_lock = threading.Lock()
_redis = None


def _get_redis():
    global _redis
    if _redis is None:
        import redis
        _redis = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=0.2, socket_timeout=0.2)
    return _redis


def reset():
    with _lock:
        _mem.clear()


def hit(key: str, limit: int, window: int) -> Tuple[bool, int]:
    """Returns (allowed, retry_after_seconds)."""
    if settings.rate_limit_backend == "memory":
        now = time.time()
        with _lock:
            start, n = _mem.get(key, (now, 0))
            if now - start >= window:
                start, n = now, 0
            n += 1
            _mem[key] = (start, n)
            return n <= limit, max(1, int(window - (now - start)))
    try:
        r = _get_redis()
        k = f"rl:{key}:{int(time.time() // window)}"
        pipe = r.pipeline()
        pipe.incr(k)
        pipe.expire(k, window)
        n = pipe.execute()[0]
        return n <= limit, window - int(time.time() % window)
    except Exception as e:  # noqa: BLE001
        log.warning("rate limiter unavailable, failing open: %s", e)
        return True, 0


def client_ip(request: Request) -> str:
    if settings.trust_proxy:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check(key: str, limit: int, window: int = 60):
    ok, retry = hit(key, limit, window)
    if not ok:
        raise HTTPException(429, "Too many requests", headers={"Retry-After": str(retry)})


def by_ip(name: str, limit_attr: str, window: int = 60):
    def dep(request: Request):
        check(f"{name}:{client_ip(request)}", getattr(settings, limit_attr), window)
    return Depends(dep)
