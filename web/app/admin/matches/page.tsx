"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { ErrorNote, StatusTag, useAdminEvents } from "@/components/admin";
import { SkRows } from "@/components/Skeleton";

export default function Matches() {
  const s = useAdminEvents(); const [err, setErr] = useState("");
  async function run(fn: () => Promise<unknown>) { setErr(""); try { await fn(); await s.reload(); } catch (e) { setErr((e as Error).message); } }
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><h1>Matches</h1><Link href="/admin/matches/new" className="btn btn-primary btn-sm">New match</Link></div><ErrorNote e={err} />
      <div className="card"><table className="t"><thead><tr><th>Match</th><th>Dates</th><th>Status</th><th>CNIC required</th><th></th></tr></thead><tbody>
        {s.events.map((e) => <tr key={e.id}>
          <td><b>{e.name}</b></td>
          <td>{e.days.map((d) => fmtDate(d.starts_at)).join(", ")}</td>
          <td><StatusTag s={e.published ? "published" : "draft"} /></td>
          <td><label><input type="checkbox" checked={e.requires_cnic} onChange={(x) => run(() => api(`/admin/events/${e.id}/requires-cnic?value=${x.target.checked}`, { method: "PUT" }))} /> {e.requires_cnic ? "Yes" : "No"}</label></td>
          <td style={{ whiteSpace: "nowrap" }}><div className="row-actions"><Link href={`/admin/matches/${e.id}/edit`} className="btn btn-outline btn-sm">Edit</Link><button className={`btn btn-sm ${e.published ? "btn-outline" : "btn-primary"}`} onClick={() => run(() => api(`/admin/events/${e.id}/publish?published=${!e.published}`, { method: "POST" }))}>{e.published ? "Unpublish" : "Publish"}</button><button className="btn btn-sm btn-text-danger" aria-label={`Delete ${e.name}`} onClick={() => { if (confirm(`Delete "${e.name}"? This can't be undone.`)) void run(() => api(`/admin/events/${e.id}`, { method: "DELETE" })); }}>Delete</button></div></td>
        </tr>)}
        {!s.loaded && <SkRows cols={5} rows={6} />}
      </tbody></table></div>
      <p className="small muted" style={{ marginTop: 10 }}>Turning on CNIC verification applies to new bookings only. Existing bookings keep their details.</p>
    </>
  );
}
