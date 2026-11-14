#!/usr/bin/env bash
# Repeatable load test. Needs the Docker Postgres from docker-compose running.
# Usage: loadtest/run.sh [USERS=1500] [CAPACITY=600] [API_PROCESSES=4] [CONCURRENCY=200] [BROWSE_REQUESTS=6000]
set -euo pipefail
cd "$(dirname "$0")/.."
USERS=${1:-1500}; CAP=${2:-600}; PROCS=${3:-4}; CONC=${4:-200}; BROWSE=${5:-6000}
export DATABASE_URL=postgresql+psycopg://pcb:pcb@localhost:5433/pcb_load ENV=dev EMAIL_BACKEND=memory
# Production-like: ticket emails/PDFs are queued for the Celery worker (queue lives in Redis db 5, cleaned up after)
export EMAIL_ASYNC=true REDIS_URL=redis://localhost:6380/5
docker exec pcbticketing-db-1 psql -U pcb -d postgres -qc "drop database if exists pcb_load" -c "create database pcb_load" >/dev/null
.venv/bin/alembic upgrade head >/dev/null 2>&1
.venv/bin/python -m loadtest.setup_data "$USERS" "$CAP" 8
pids=(); urls=()
for i in $(seq 1 "$PROCS"); do
  port=$((8000 + i))
  RATE_LIMIT_BACKEND=memory RATE_AUTH_PER_MIN=10000000 RATE_LOGIN_PER_EMAIL=10000000 RATE_BOOKING_PER_MIN=10000000 \
  RATE_SCAN_PER_MIN=10000000 RATE_WEBHOOK_PER_MIN=10000000 RATE_PUBLIC_PER_MIN=10000000 \
  .venv/bin/uvicorn app.main:app --port "$port" --log-level warning >/tmp/pcb_load_api_$i.log 2>&1 &
  pids+=($!); urls+=("http://127.0.0.1:$port")
done
trap 'kill "${pids[@]}" 2>/dev/null || true; docker exec pcbticketing-redis-1 redis-cli -n 5 flushdb >/dev/null 2>&1 || true' EXIT
sleep 6
.venv/bin/python -m loadtest.run "$(IFS=,; echo "${urls[*]}")" "$BROWSE" "$CONC"
