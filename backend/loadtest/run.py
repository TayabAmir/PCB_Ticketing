"""Load test: browse, simultaneous sale-open rush (oversell check), payments + duplicate webhooks, gate scanning.
Usage: python -m loadtest.run BASE_URL BROWSE_REQUESTS CONCURRENCY"""
import asyncio
import random
import json
import statistics
import sys
import time
from pathlib import Path

from sqlalchemy import func, select

from app.config import settings
from app.db import SessionLocal
from app.models import (Booking, BookingStatus, PaymentTransaction, Ticket, TicketCategory, TicketRedemption,
                        TicketStatus)
from app.payments.providers import sign

BASE = sys.argv[1]
BROWSE_N = int(sys.argv[2])
CONC = int(sys.argv[3])
D = json.loads(Path(__file__).with_name("data.json").read_text())
report: list = []



class Resp:
    def __init__(self, status, body):
        self.status_code, self._body = status, body

    def json(self):
        return json.loads(self._body)


class Client:
    """Minimal HTTP/1.1 keep-alive client on raw asyncio sockets (httpx was the bottleneck in this environment)."""

    def __init__(self, bases, size):
        self.targets = []
        for base in bases.split(","):  # several API processes = a load balancer spreading requests
            host, port = base.split("//")[1].split(":")
            pool = asyncio.Queue()
            for _ in range(size):
                pool.put_nowait(None)
            self.targets.append((host, int(port), pool))
        self.n = 0

    async def request(self, method, path, headers=None, json=None, content=None):  # noqa: A002
        body = content if content is not None else (__import__("json").dumps(json).encode() if json is not None else b"")
        h = {"Host": "api", "Content-Length": str(len(body)), **({"Content-Type": "application/json"} if json is not None else {}), **(headers or {})}
        req = (f"{method} {path} HTTP/1.1\r\n" + "".join(f"{k}: {v}\r\n" for k, v in h.items()) + "\r\n").encode() + body
        self.n += 1
        self.host, self.port, self.pool = self.targets[self.n % len(self.targets)]
        host, port, pool = self.host, self.port, self.pool
        conn = await pool.get()
        try:
            for attempt in (0, 1):
                if conn is None:
                    conn = await asyncio.open_connection(host, port)
                r, w = conn
                try:
                    w.write(req)
                    await w.drain()
                    head = await r.readuntil(b"\r\n\r\n")
                    lines = head.decode().split("\r\n")
                    status = int(lines[0].split()[1])
                    n = next((int(x.split(":")[1]) for x in lines if x.lower().startswith("content-length")), 0)
                    data = await r.readexactly(n) if n else b""
                    return Resp(status, data)
                except (ConnectionError, asyncio.IncompleteReadError, OSError):
                    w.close()
                    conn = None
                    if attempt:
                        raise
        finally:
            pool.put_nowait(conn)

    async def request_safe(self, *a, **k):
        return await self.request(*a, **k)


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(len(xs) * p))] if xs else 0


class Phase:
    def __init__(self, name):
        self.name, self.lat, self.codes = name, [], {}

    async def call(self, client, sem, method, url, **kw):
        async with sem:
            for attempt in range(6):
                t = time.perf_counter()
                try:
                    r = await asyncio.wait_for(client.request(method, url, **kw), 90)
                    code = r.status_code
                except Exception as e:  # noqa: BLE001
                    r, code = None, type(e).__name__
                self.lat.append((time.perf_counter() - t) * 1000)
                self.codes[code] = self.codes.get(code, 0) + 1
                if code != 503:
                    return r
                await asyncio.sleep(1 + random.random())  # "busy": wait for Retry-After and try again
            return r

    def done(self, wall):
        n = len(self.lat)
        row = {"phase": self.name, "requests": n, "rps": round(n / wall, 1), "p50_ms": round(statistics.median(self.lat)),
               "p95_ms": round(pct(self.lat, .95)), "p99_ms": round(pct(self.lat, .99)), "max_ms": round(max(self.lat)),
               "status": dict(sorted(self.codes.items(), key=lambda kv: str(kv[0])))}
        report.append(row)
        print(f"{row['phase']:<34} n={n:<6} {row['rps']:>7} req/s  p50={row['p50_ms']}ms p95={row['p95_ms']}ms "
              f"p99={row['p99_ms']}ms max={row['max_ms']}ms  {row['status']}", flush=True)


def auth(tok):
    return {"Authorization": f"Bearer {tok}"}


async def main():
    if True:
        c = Client(BASE, CONC)
        sem = asyncio.Semaphore(CONC)
        users, ops, cap = D["user_tokens"], D["op_tokens"], D["capacity"]

        # 1. Browsing (public pages, the heaviest read traffic)
        ph = Phase("browse (events/detail/availability)")
        paths = ["/api/events", f"/api/events/{D['event_id']}", f"/api/event-days/{D['day_id']}/availability", "/api/site"]
        t = time.perf_counter()
        await asyncio.gather(*[ph.call(c, sem, "GET", paths[i % 4]) for i in range(BROWSE_N)])
        ph.done(time.perf_counter() - t)

        # 2. Sale-open rush: every user tries to buy 1 ticket at the same moment; demand >> supply
        ph = Phase("booking rush (all at once)")
        t = time.perf_counter()
        rs = await asyncio.gather(*[ph.call(c, sem, "POST", "/api/bookings", headers={**auth(tok), "Idempotency-Key": f"k{i}"},
                                            json={"items": [{"inventory_id": D["inventory_id"], "quantity": 1}]})
                                    for i, tok in enumerate(users)])
        ph.done(time.perf_counter() - t)
        won = [(i, r.json()["id"]) for i, r in enumerate(rs) if r is not None and r.status_code == 200]

        # 2b. Retry storm: winners resend the same booking with the same Idempotency-Key (double clicks / retries)
        ph = Phase("booking retries (same idem key)")
        t = time.perf_counter()
        rs2 = await asyncio.gather(*[ph.call(c, sem, "POST", "/api/bookings", headers={**auth(users[i]), "Idempotency-Key": f"k{i}"},
                                             json={"items": [{"inventory_id": D["inventory_id"], "quantity": 1}]}) for i, _ in won])
        ph.done(time.perf_counter() - t)
        same = sum(1 for (i, bid), r in zip(won, rs2) if r is not None and r.status_code == 200 and r.json()["id"] == bid)

        # 3. Payment: start checkout, then provider webhook delivered twice concurrently (a normal provider retry)
        ph = Phase("pay: start checkout")
        t = time.perf_counter()
        pays = await asyncio.gather(*[ph.call(c, sem, "POST", f"/api/bookings/{bid}/pay", headers=auth(users[i])) for i, bid in won])
        ph.done(time.perf_counter() - t)
        events = []
        for n, ((i, bid), r) in enumerate(zip(won, pays)):
            if r is not None and r.status_code == 200:
                ref = r.json()["provider_ref"]
                for dup in (0, 1):
                    body = json.dumps({"event_id": f"load-{n}-{dup}", "provider_ref": ref, "status": "paid", "amount_pkr": 1500}).encode()
                    events.append(body)
        ph = Phase("webhook: paid (each sent twice)")
        t = time.perf_counter()
        await asyncio.gather(*[ph.call(c, sem, "POST", "/api/webhooks/payments", content=b,
                                       headers={"X-Signature": sign(b, settings.webhook_secret)}) for b in events])
        ph.done(time.perf_counter() - t)

        # 4. Customers open their tickets
        ph = Phase("my tickets (list + QR)")
        t = time.perf_counter()
        tk = await asyncio.gather(*[ph.call(c, sem, "GET", "/api/tickets", headers=auth(users[i])) for i, _ in won])
        ph.done(time.perf_counter() - t)
        tokens = [r.json()[0]["qr_token"] for r in tk if r is not None and r.status_code == 200 and r.json()]

        # 5. Gate entry: each ticket scanned twice at the same moment on two different gates (duplicate race)
        ph = Phase("gate scan (each ticket x2, racing)")
        jobs = []
        for n, token in enumerate(tokens):
            for k in (0, 1):
                jobs.append(ph.call(c, sem, "POST", "/api/gate/scan", headers=auth(ops[(n + k) % len(ops)]), json={"token": token}))
        t = time.perf_counter()
        scans = await asyncio.gather(*jobs)
        ph.done(time.perf_counter() - t)
        results = {}
        for r in scans:
            if r is not None and r.status_code == 200:
                results[r.json()["result"]] = results.get(r.json()["result"], 0) + 1

    # ---- correctness checks straight from the database ----
    with SessionLocal() as db:
        inv = db.get(TicketCategory, D["inventory_id"])
        confirmed = db.scalar(select(func.count()).select_from(Booking).where(Booking.status == BookingStatus.confirmed))
        tickets = db.scalar(select(func.count()).select_from(Ticket))
        redeemed = db.scalar(select(func.count()).select_from(Ticket).where(Ticket.status == TicketStatus.redeemed))
        redemptions = db.scalar(select(func.count()).select_from(TicketRedemption))
        paid_tx = db.scalar(select(func.count()).select_from(PaymentTransaction))
    checks = [
        ("bookings accepted == capacity (no oversell, none lost)", len(won) == cap, f"{len(won)} accepted of {len(users)} users, capacity {cap}"),
        ("inventory sold+reserved never above capacity", inv.sold + inv.reserved <= inv.capacity, f"sold={inv.sold} reserved={inv.reserved} capacity={inv.capacity}"),
        ("retried bookings returned the original booking", same == len(won), f"{same}/{len(won)}"),
        ("one payment per booking", paid_tx == len(won), f"{paid_tx} payments for {len(won)} bookings"),
        ("every paid booking confirmed exactly once", confirmed == len(won) and inv.sold == len(won), f"confirmed={confirmed} sold={inv.sold}"),
        ("exactly one ticket per admission", tickets == len(won), f"{tickets} tickets for {len(won)} admissions"),
        ("racing double-scans: one admitted per ticket", results.get("admitted") == len(tokens) and results.get("duplicate") == len(tokens),
         f"{results}"),
        ("one redemption record per ticket", redemptions == len(tokens) and redeemed == len(tokens), f"redemptions={redemptions} redeemed={redeemed}"),
        ("no server errors (5xx / timeouts)", all(not (isinstance(k, int) and k >= 500) and isinstance(k, int) for row in report for k in row["status"]),
         "see status columns"),
    ]
    print("\nCORRECTNESS")
    for name, ok, detail in checks:
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}: {detail}")
    Path(__file__).with_name("results.json").write_text(json.dumps({"phases": report, "checks": [{"check": n, "pass": ok, "detail": d} for n, ok, d in checks]}, indent=1))
    sys.exit(0 if all(ok for _, ok, _ in checks) else 1)


asyncio.run(main())
