"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime, pkr } from "@/lib/format";
import { Card, ErrorNote, Kpi, StatusTag } from "@/components/admin";

interface P { id: string; booking_id: string; provider: string; provider_ref: string; amount_pkr: number; status: string; created_at: string }
export default function Payments() {
  const [d, setD] = useState<{ by_status: Record<string, number>; items: P[] } | null>(null); const [rec, setRec] = useState<{ id: string; booking_id: string; amount_pkr: number; status: string }[]>([]); const [err, setErr] = useState("");
  useEffect(() => { Promise.all([api<{ by_status: Record<string, number>; items: P[] }>("/admin/payments?limit=100"), api<typeof rec>("/admin/payments/reconcile")]).then(([a, b]) => { setD(a); setRec(b); }).catch((e) => setErr(e.message)); }, []);
  return (
    <>
      <h1>Payments</h1><ErrorNote e={err} />
      <div className="kpis">{["paid", "initiated", "failed", "refunded"].map((k) => <Kpi key={k} label={k === "initiated" ? "Awaiting payment" : k[0].toUpperCase() + k.slice(1)} value={d?.by_status[k] ?? 0} />)}</div>
      {rec.length > 0 && <div className="alert err"><b>{rec.length} payment(s) need reconciliation.</b> Money was received but the booking could not be confirmed (paid after expiry or amount mismatch). Refund these.</div>}
      <Card><table className="t"><thead><tr><th>Payment</th><th>Booking</th><th>Provider</th><th>Amount</th><th>Status</th><th>Created</th></tr></thead><tbody>
        {d?.items.map((p) => <tr key={p.id}><td className="small">{p.provider_ref.slice(0, 14)}</td><td className="small">{p.booking_id.slice(0, 8)}</td><td>{p.provider}</td><td>{pkr(p.amount_pkr)}</td><td><StatusTag s={p.status} /></td><td>{fmtDateTime(p.created_at)}</td></tr>)}
      </tbody></table></Card>
    </>
  );
}
