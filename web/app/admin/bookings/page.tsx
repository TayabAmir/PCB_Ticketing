"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Select from "@/components/Select";
import { fmtDateTime, pkr } from "@/lib/format";
import { ErrorNote, MatchFilter, StatusTag, useMatchFilter } from "@/components/admin";
import { SkRows } from "@/components/Skeleton";

interface B { id: string; customer: string; status: string; total_pkr: number; tickets: number; created_at: string }
export default function Bookings() {
  const m = useMatchFilter();
  const [d, setD] = useState<{ total: number; items: B[] } | null>(null); const [status, setStatus] = useState(""); const [q, setQ] = useState(""); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => { if (!m.ready) return; setLoading(true); const t = setTimeout(() => api<{ total: number; items: B[] }>(`/admin/bookings?limit=100${status ? `&status=${status}` : ""}${q ? `&email=${encodeURIComponent(q)}` : ""}${m.param ? `&${m.param}` : ""}`).then(setD).catch((e) => setErr(e.message)).finally(() => setLoading(false)), 250); return () => clearTimeout(t); }, [status, q, m.param, m.ready]);
  return (
    <>
      <h1>Bookings</h1><ErrorNote e={err} />
      <div className="toolbar">
        <MatchFilter f={m} />
        <input className="input" style={{ width: 240 }} placeholder="Search by customer email" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select ariaLabel="Status" width={170} value={status} onChange={setStatus} options={[{ value: "", label: "All statuses" }, ...["pending", "confirmed", "expired", "cancelled", "refunded"].map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))]} />
        <span className="muted small">{d ? `${d.total.toLocaleString()} bookings` : "Loading…"}</span>
      </div>
      <div className={`card${loading && d ? " stale" : ""}`}><table className="t"><thead><tr><th>Booking</th><th>Customer</th><th>Status</th><th>Tickets</th><th>Total</th><th>Created</th></tr></thead><tbody>
        {d?.items.map((b) => <tr key={b.id}><td className="small">{b.id.slice(0, 8)}</td><td>{b.customer}</td><td><StatusTag s={b.status} /></td><td>{b.tickets}</td><td>{pkr(b.total_pkr)}</td><td>{fmtDateTime(b.created_at)}</td></tr>)}
        {!d && !err && <SkRows cols={6} rows={8} />}
        {d && d.items.length === 0 && <tr><td colSpan={6} className="muted">No bookings match these filters.</td></tr>}
      </tbody></table></div>
    </>
  );
}
