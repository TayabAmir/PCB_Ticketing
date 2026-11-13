"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { pkr } from "@/lib/format";
import type { Booking } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

export default function Checkout({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, ready } = useAuth();
  const router = useRouter();
  const [b, setB] = useState<Booking | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (ready && !me) { router.push(`/login?next=${encodeURIComponent(`/checkout/${id}`)}`); return; }
    if (me) api<Booking>(`/bookings/${id}`).then(setB).catch((e) => setErr(e.message));
  }, [ready, me, id, router]);
  useEffect(() => {
    if (!b || b.status !== "pending") return;
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(b.expires_at).getTime() - Date.now()) / 1000)));
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t);
  }, [b]);

  async function pay() {
    setBusy(true); setErr("");
    try { const r = await api<{ checkout_url: string }>(`/bookings/${id}/pay`, { method: "POST" }); window.location.href = r.checkout_url; }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  async function cancel() {
    try { await api(`/bookings/${id}/cancel`, { method: "POST" }); router.push("/"); } catch (e) { setErr((e as Error).message); }
  }

  const expired = b?.status === "pending" && left === 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  return (
    <main className="container" style={{ maxWidth: 560, padding: "32px 20px" }}>
      <h1 style={{ fontSize: 26, marginBottom: 16 }}>Checkout</h1>
      {err && <div className="alert err" role="alert">{err}</div>}
      {!b && !err && <p className="muted">Loading…</p>}
      {b && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between" }}><b>Booking</b><span className={`tag ${b.status === "confirmed" ? "" : b.status === "pending" ? "warn" : "gray"}`}>{b.status}</span></div>
          <div className="small muted" style={{ margin: "4px 0 12px" }}>{b.items.reduce((n, i) => n + i.quantity, 0)} ticket(s)</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, borderTop: "1px solid var(--line)", paddingTop: 12 }}><span>Total</span><span>{pkr(b.total_pkr)}</span></div>
          {b.status === "pending" && !expired && <>
            <div className="alert ok" style={{ marginTop: 14 }}>Your seats are held for <b>{mm}:{ss}</b>. Complete payment before the timer ends.</div>
            <button className="btn btn-primary" style={{ width: "100%" }} onClick={pay} disabled={busy}>{busy ? "Redirecting…" : "Pay now"}</button>
            <button className="btn btn-outline" style={{ width: "100%", marginTop: 8 }} onClick={cancel}>Cancel booking</button>
          </>}
          {(expired || b.status === "expired") && <div className="alert err" style={{ marginTop: 14 }}>This reservation expired and the seats were released. <Link href="/">Start again</Link></div>}
          {b.status === "confirmed" && <div className="alert ok" style={{ marginTop: 14 }}>Payment received. Your tickets are ready. <Link href="/account/tickets">View my tickets</Link></div>}
          {b.status === "cancelled" && <div className="alert err" style={{ marginTop: 14 }}>This booking was cancelled.</div>}
        </div>
      )}
    </main>
  );
}
