"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ErrorNote, MatchFilter, StatusTag, useMatchFilter } from "@/components/admin";
import { SkRows } from "@/components/Skeleton";

interface R { id: string; booking_id: string; reason: string; status: string }
export default function Refunds() {
  const m = useMatchFilter();
  const [rows, setRows] = useState<R[] | null>(null); const [err, setErr] = useState(""); const [loading, setLoading] = useState(true);
  const load = useCallback(() => { setLoading(true); return api<R[]>(`/admin/refunds${m.param ? `?${m.param}` : ""}`).then(setRows).catch((e) => setErr(e.message)).finally(() => setLoading(false)); }, [m.param]);
  useEffect(() => { if (m.ready) void load(); }, [load, m.ready]);
  async function decide(id: string, approve: boolean) { setErr(""); try { await api(`/admin/refunds/${id}/decision?approve=${approve}`, { method: "POST" }); await load(); } catch (e) { setErr((e as Error).message); } }
  return (
    <>
      <h1>Refunds</h1><ErrorNote e={err} />
      <div className="toolbar"><MatchFilter f={m} /><span className="muted small">{rows ? `${rows.length} request${rows.length === 1 ? "" : "s"}` : "Loading…"}</span></div>
      <div className={`card${loading && rows ? " stale" : ""}`}><table className="t"><thead><tr><th>Booking</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>
        {rows?.map((r) => <tr key={r.id}><td className="small">{r.booking_id.slice(0, 8)}</td><td>{r.reason || "—"}</td><td><StatusTag s={r.status} /></td>
          <td>{r.status === "requested" && <><button className="btn btn-primary btn-sm" onClick={() => decide(r.id, true)}>Approve</button> <button className="btn btn-outline btn-sm" onClick={() => decide(r.id, false)}>Reject</button></>}</td></tr>)}
        {!rows && !err && <SkRows cols={4} rows={5} />}
        {rows?.length === 0 && <tr><td colSpan={4} className="muted">No refund requests.</td></tr>}
      </tbody></table></div>
      <p className="small muted" style={{ marginTop: 10 }}>Approving refunds the payment, cancels the tickets and returns the seats to sale. A booking with a ticket already used can't be refunded.</p>
    </>
  );
}
