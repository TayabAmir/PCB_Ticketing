"use client";
import { useEffect, useMemo, useState } from "react";

/**
 * Current time on the SERVER's clock (so a wrong clock on the visitor's device doesn't matter), that updates
 * itself at each of the given moments (e.g. when ticket sales open or close) without any page refresh.
 */
export function useNow(moments: (string | null | undefined)[], countdownTo: (string | null | undefined)[] = []): number {
  const [offset, setOffset] = useState(0);        // server time minus device time, in ms
  const [now, setNow] = useState(() => Date.now());
  const [tick, setTick] = useState(0);
  const key = useMemo(() => moments.filter(Boolean).join("|"), [moments]);
  const cdKey = useMemo(() => countdownTo.filter(Boolean).join("|"), [countdownTo]);

  // Learn the offset from the server, and re-check every few minutes and when the tab becomes visible again.
  useEffect(() => {
    let live = true;
    const sync = async () => {
      try {
        const t0 = Date.now();
        const res = await fetch("/api/site", { cache: "no-store" });
        const j = (await res.json()) as { server_time?: string };
        const t1 = Date.now();
        if (live && j.server_time) setOffset(new Date(j.server_time).getTime() - (t0 + t1) / 2);
      } catch { /* keep the device clock */ }
    };
    void sync();
    const id = setInterval(sync, 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") { void sync(); setTick((t) => t + 1); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  // Wake up exactly when the next moment arrives.
  useEffect(() => {
    const current = Date.now() + offset;
    setNow(current);
    const future = key ? key.split("|").map((m) => new Date(m).getTime()).filter((t) => t > current) : [];
    if (future.length === 0 && !cdKey) return;
    let delay = future.length ? Math.min(Math.min(...future) - current + 200, 60 * 60_000) : 60 * 60_000;  // re-check at least hourly
    // Countdown labels: redraw every second in the last hour before a sale opens, every 15 seconds in the last day.
    const cd = cdKey ? cdKey.split("|").map((m) => new Date(m).getTime() - current).filter((ms) => ms > 0) : [];
    if (cd.length) {
      const soonest = Math.min(...cd);
      if (soonest <= 60 * 60_000) delay = Math.min(delay, 1000);
      else if (soonest <= 24 * 60 * 60_000) delay = Math.min(delay, 15_000);
    }
    const id = setTimeout(() => setTick((t) => t + 1), delay);
    return () => clearTimeout(id);
  }, [key, cdKey, offset, tick]);

  return now;
}
