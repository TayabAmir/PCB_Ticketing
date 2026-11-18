"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime, pkr } from "@/lib/format";
import { Card, ErrorNote, Kpi, MatchFilter, StatusTag, useMatchFilter } from "@/components/admin";
import { SkKpis, SkRows } from "@/components/Skeleton";

const METHOD: Record<string, string> = { card: "Card", jazzcash: "JazzCash", easypaisa: "Easypaisa", raast: "Raast QR" };
interface P { id: string; booking_id: string; provider: string; method: string | null; provider_ref: string; amount_pkr: number; status: string; created_at: string }
export default function Payments() {
  const m = useMatchFilter();
  const [d, setD] = useState<{ by_status: Record<string, number>; items: P[] } | null>(null); const [rec, setRec] = useState<{ id: string; booking_id: string; amount_pkr: number; status: string }[]>([]); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  async function refund(id: string) {
    if (!confirm("Refund this payment to the customer? This can't be undone.")) return;
    try { await api(`/admin/payments/${id}/refund`, { method: "POST" }); await load(); } catch (e) { setErr((e as Error).message); }
  }
  const load = () => Promise.all([api<{ by_status: Record<string, number>; items: P[] }>(`/admin/payments?limit=100${m.param ? `&${m.param}` : ""}`), api<typeof rec>("/admin/payments/reconcile")]).then(([a, b]) => { setD(a); setRec(b); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  useEffect(() => { if (!m.ready) return; setLoading(true); void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [m.param, m.ready]);
  return (
    <>
      <h1>Payments</h1><ErrorNote e={err} />
      <div className="toolbar"><MatchFilter f={m} /></div>
      {!d && !err ? <SkKpis /> : <div className={`kpis${loading ? " stale" : ""}`}>{["paid", "initiated", "failed", "refunded"].map((k) => <Kpi key={k} label={k === "initiated" ? "Awaiting payment" : k[0].toUpperCase() + k.slice(1)} value={d?.by_status[k] ?? 0} />)}</div>}
      {rec.length > 0 && <div className="alert err"><b>{rec.length} payment(s) need reconciliation.</b> Money was received but the booking could not be confirmed (paid after expiry or amount mismatch). Refund these.
        {rec.map((r) => <div key={r.id} style={{ marginTop: 8, display: "flex", gap: 10, alignItems: "center" }}><span className="small">Booking {r.booking_id.slice(0, 8)} · {pkr(r.amount_pkr)}</span><button className="btn btn-sm btn-outline" onClick={() => refund(r.id)}>Refund</button></div>)}</div>}
      <div className={`card${loading && d ? " stale" : ""}`}><table className="t"><thead><tr><th>Payment</th><th>Booking</th><th>Method</th><th>Amount</th><th>Status</th><th>Created</th></tr></thead><tbody>
        {d?.items.map((p) => <tr key={p.id}><td className="small">{p.provider_ref.slice(0, 14)}</td><td className="small">{p.booking_id.slice(0, 8)}</td><td>{METHOD[p.method ?? ""] ?? p.provider}</td><td>{pkr(p.amount_pkr)}</td><td><StatusTag s={p.status} /></td><td>{fmtDateTime(p.created_at)}</td></tr>)}
        {!d && !err && <SkRows cols={6} rows={8} />}
        {d && d.items.length === 0 && <tr><td colSpan={6} className="muted">No payments for this match yet.</td></tr>}
      </tbody></table></div>
    </>
  );
}
