"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Select from "@/components/Select";
import { ErrorNote, MatchFilter, StatusTag, useMatchFilter } from "@/components/admin";
import { SkRows } from "@/components/Skeleton";

interface T { id: string; booking_id: string; status: string; redeemed_at: string | null }
export default function Tickets() {
  const m = useMatchFilter();
  const [d, setD] = useState<{ total: number; items: T[] } | null>(null); const [status, setStatus] = useState(""); const [bk, setBk] = useState(""); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  const load = () => api<{ total: number; items: T[] }>(`/admin/tickets?limit=100${status ? `&status=${status}` : ""}${bk ? `&booking_id=${bk}` : ""}${m.param ? `&${m.param}` : ""}`).then(setD).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  useEffect(() => { if (!m.ready) return; setLoading(true); const t = setTimeout(load, 250); return () => clearTimeout(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [status, bk, m.param, m.ready]);
  async function voidIt(id: string) { if (!confirm("Void this ticket? It will be rejected at the gate.")) return; setErr(""); try { await api(`/admin/tickets/${id}/void`, { method: "POST" }); await load(); } catch (e) { setErr((e as Error).message); } }
  return (
    <>
      <h1>Tickets</h1><ErrorNote e={err} />
      <div className="toolbar">
        <MatchFilter f={m} />
        <input className="input" style={{ width: 300 }} placeholder="Filter by full booking id" value={bk} onChange={(e) => setBk(e.target.value.trim())} />
        <Select ariaLabel="Status" width={170} value={status} onChange={setStatus} options={[{ value: "", label: "All statuses" }, ...["issued", "redeemed", "void"].map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))]} />
        <span className="muted small">{d ? `${d.total.toLocaleString()} tickets` : "Loading…"}</span>
      </div>
      <div className={`card${loading && d ? " stale" : ""}`}><table className="t"><thead><tr><th>Ticket</th><th>Booking</th><th>Status</th><th>Used at</th><th></th></tr></thead><tbody>
        {d?.items.map((t) => <tr key={t.id}><td className="small">{t.id.slice(0, 8)}</td><td className="small">{t.booking_id.slice(0, 8)}</td><td><StatusTag s={t.status} /></td><td>{t.redeemed_at ? new Date(t.redeemed_at).toLocaleTimeString("en-GB") : "—"}</td>
          <td>{t.status === "issued" && <button className="btn btn-outline btn-sm" onClick={() => voidIt(t.id)}>Void</button>}</td></tr>)}
        {!d && !err && <SkRows cols={5} rows={8} />}
        {d && d.items.length === 0 && <tr><td colSpan={5} className="muted">No tickets match these filters.</td></tr>}
      </tbody></table></div>
    </>
  );
}
