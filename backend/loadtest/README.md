# Load test

Simulates the busiest real moments and checks the hard rules while doing it.

```bash
backend/loadtest/run.sh [USERS=1500] [CAPACITY=600] [API_PROCESSES=4] [CONCURRENCY=200] [BROWSE_REQUESTS=6000]
```

It needs the Docker Postgres/Redis from `docker-compose.yml`. It creates a throwaway database (`pcb_load`), starts 4 API
processes (requests are spread round-robin, like a load balancer), runs everything, then stops them. Your dev data is untouched.
Raw numbers are written to `loadtest/results.json`.

**What it does**
1. **Browsing:** thousands of requests for matches, match detail and stand availability.
2. **Sale-open rush:** 1,500 fans press "buy" at the same instant for a stand with 600 tickets.
3. **Retry storm:** the winners resend the same booking (double-clicks, flaky network).
4. **Payment:** checkout, then the provider's "paid" webhook delivered twice for every booking.
5. **My tickets:** every buyer opens their tickets.
6. **Gate entry:** every ticket is scanned twice at the same moment on two different gates.

**What must hold (the test fails otherwise):** no overselling, every payment confirmed exactly once, exactly one ticket per
admission, each ticket admitted exactly once, and no server errors.

## Results (laptop, Docker Desktop Postgres, other apps running; real capacity on a server is higher)

Final run, 20 concurrent clients, 4 API processes, 1,500 users, 600 tickets:

| Phase | Requests | Per second | p50 | p95 | p99 |
|---|---|---|---|---|---|
| Browsing | 3,000 | 303 | 40 ms | 168 ms | 320 ms |
| Booking rush (all at once) | 1,500 | 155 | 110 ms | 277 ms | 344 ms |
| Booking retries (same key) | 600 | 247 | 69 ms | 132 ms | 281 ms |
| Start payment | 600 | 260 | 74 ms | 103 ms | 115 ms |
| Payment webhooks (x2 each) | 1,200 | 68 | 259 ms | 527 ms | 849 ms |
| My tickets | 600 | 183 | 100 ms | 197 ms | 390 ms |
| Gate scan (each ticket x2) | 1,200 | 99 | 179 ms | 386 ms | 475 ms |

All correctness checks passed. At 200 concurrent clients (an extreme spike) it still produced zero errors; requests simply queue,
so p50 rises to about 1 to 2 seconds.

## Problems this test found and that are now fixed
- **Server crashes (HTTP 500) under a sale-open rush:** every request held a database connection while waiting for the
  contended stand counter, exhausting the connection pool. Now: sold-out requests are answered without taking the lock, the
  lock is taken last and held only briefly, and an overloaded server answers `503 busy, retry` instead of crashing.
- **Connection/thread deadlock (30 to 40 second stalls with an idle CPU):** each request kept a database connection while
  waiting for a worker thread to run its endpoint. The login check now releases the connection immediately.
  Gate scanning went from 24 to 99 scans per second.
- **Slow payment confirmation:** building the ticket PDF and emailing it ran inside the payment webhook. With
  `EMAIL_ASYNC=true` (production) this now runs on the Celery worker, doubling webhook throughput.

## Not covered
- Real Safepay latency, real email delivery, a real network between servers, and a production-sized database.
- Rate limiting is switched off for the test (all traffic comes from one machine); it is covered by unit tests.
- Gate scanning at 16 gates is about 8 to 30 scans per second at peak, well under the 99 per second measured here.
