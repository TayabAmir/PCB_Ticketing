"""Assigned seats use configured blocks and rows or the original capacity-based layout.
Seat identifiers are local to an inventory row, e.g. A2-F-12 (block A2, row F, seat 12).
"""
from __future__ import annotations

import random
from functools import lru_cache
from math import ceil, sqrt

ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # no I or O, they look like 1 and 0
BLOCK_TARGET = 300


def configured_blocks(enclosure):
    """Freeze a stored layout for the cached seat functions. Empty selects the legacy layout."""
    return tuple((b["code"], b["tier"], b["col"], tuple(b["rows"].items()))
                 for b in enclosure.seat_blocks or ())


@lru_cache(maxsize=64)
def layout(capacity: int, blocks: tuple = ()) -> tuple:
    """Blocks as (code, tier, col, ((row_label, seats), ...)). Total seats == capacity."""
    if blocks:
        return blocks
    capacity = max(1, capacity)
    n = ceil(capacity / BLOCK_TARGET)
    tiers = 2 if n >= 4 else 1
    cols = ceil(n / tiers)
    count = tiers * cols
    base, extra = divmod(capacity, count)
    blocks, k = [], 0
    for t in range(tiers):
        for c in range(cols):
            size = base + (1 if k < extra else 0)
            k += 1
            nrows = min(len(ROW_LETTERS), max(1, round(sqrt(size / 2.2))))
            per = ceil(size / nrows)
            nrows = ceil(size / per)
            rows = tuple((ROW_LETTERS[i], per if i < nrows - 1 else size - per * (nrows - 1)) for i in range(nrows))
            blocks.append((f"{'AB'[t]}{c + 1}", t, c, rows))
    return tuple(blocks)


@lru_cache(maxsize=64)
def all_seats(capacity: int, blocks: tuple = ()) -> tuple:
    return tuple(f"{b}-{r}-{n}" for b, _, _, rows in layout(capacity, blocks) for r, cnt in rows for n in range(1, cnt + 1))


@lru_cache(maxsize=64)
def _seat_set(capacity: int, blocks: tuple = ()) -> frozenset:
    return frozenset(all_seats(capacity, blocks))


def is_valid(capacity: int, seat: str, blocks: tuple = ()) -> bool:
    return seat in _seat_set(capacity, blocks)


def label(seat: str | None) -> str:
    """'A2-F-12' -> 'Block A2 · Row F · Seat 12'."""
    if not seat:
        return ""
    b, r, n = seat.split("-")
    return f"Block {b} · Row {r} · Seat {n}"


def pick_free(capacity: int, taken: set, qty: int, rnd: random.Random | None = None, blocks: tuple = ()) -> list:
    """Seats for a booking that didn't choose any: side by side in one row where possible, else any free seats."""
    rnd = rnd or random.Random()
    rows = [(b, r, cnt) for b, _, _, rr in layout(capacity, blocks) for r, cnt in rr]
    rnd.shuffle(rows)
    for b, r, cnt in rows:
        run = []
        for n in range(1, cnt + 1):
            s = f"{b}-{r}-{n}"
            run = run + [s] if s not in taken else []
            if len(run) == qty:
                return run
    free = [s for s in all_seats(capacity, blocks) if s not in taken]
    return rnd.sample(free, qty) if len(free) >= qty else []


def fill_order(capacity: int, rnd: random.Random, blocks: tuple = ()) -> list:
    """Order in which a realistic crowd takes seats: front rows and middle blocks go first (used for demo data)."""
    blocks = layout(capacity, blocks)
    cols = max(c for _, _, c, _ in blocks) + 1
    rows = []
    for b, t, c, rr in blocks:
        for i, (r, cnt) in enumerate(rr):
            key = rnd.random() + (i + t * len(rr)) * 0.05 + abs(c - (cols - 1) / 2) * 0.15
            start = rnd.randrange(cnt)
            rows.append((key, [f"{b}-{r}-{(start + j) % cnt + 1}" for j in range(cnt)]))
    rows.sort(key=lambda x: x[0])
    return [s for _, seats in rows for s in seats]
