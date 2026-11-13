"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { pkr } from "@/lib/format";
import { ErrorNote, EventDayPicker, useAdminEvents } from "@/components/admin";

interface Row { inventory_id: string; event_day_id: string; enclosure: string; category: string; price_pkr: number; capacity: number; sold: number; reserved: number }

export default function Pricing() {
  const s = useAdminEvents();
  const [rows, setRows] = useState<Row[]>([]); const [err, setErr] = useState(""); const [edit, setEdit] = useState<Record<string, { price: string; cap: string }>>({});
  const load = () => s.eventId && api<{ rows: Row[] }>(`/admin/reports/sales?event_id=${s.eventId}`).then((r) => setRows(r.rows.filter((x) => x.event_day_id === s.dayId))).catch((e) => setErr(e.message));
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [s.eventId, s.dayId]);
  async function save(r: Row) {
    const e = edit[r.inventory_id]; if (!e) return; setErr("");
    try { await api(`/admin/inventory/${r.inventory_id}`, { method: "PATCH", json: { price_pkr: Number(e.price), capacity: Number(e.cap) } }); setEdit(({ [r.inventory_id]: _, ...rest }) => rest); await load(); }
    catch (x) { setErr((x as Error).message); }
  }
  return (
    <>
      <h1>Stands and pricing</h1><ErrorNote e={err} /><EventDayPicker s={s} />
      <div className="card"><table className="t"><thead><tr><th>Stand</th><th>Type</th><th>Price</th><th>Capacity</th><th>Sold</th><th>Held</th><th></th></tr></thead><tbody>
        {rows.map((r) => { const e = edit[r.inventory_id]; return <tr key={r.inventory_id}>
          <td><b>{r.enclosure}</b></td><td>{r.category}</td>
          <td>{e ? <input className="input" style={{ width: 100 }} type="number" min={0} value={e.price} onChange={(x) => setEdit({ ...edit, [r.inventory_id]: { ...e, price: x.target.value } })} /> : pkr(r.price_pkr)}</td>
          <td>{e ? <input className="input" style={{ width: 90 }} type="number" min={0} value={e.cap} onChange={(x) => setEdit({ ...edit, [r.inventory_id]: { ...e, cap: x.target.value } })} /> : r.capacity.toLocaleString()}</td>
          <td>{r.sold.toLocaleString()}</td><td>{r.reserved}</td>
          <td>{e ? <><button className="btn btn-primary btn-sm" onClick={() => save(r)}>Save</button> <button className="btn btn-outline btn-sm" onClick={() => setEdit(({ [r.inventory_id]: _, ...rest }) => rest)}>Cancel</button></>
            : <button className="btn btn-outline btn-sm" onClick={() => setEdit({ ...edit, [r.inventory_id]: { price: String(r.price_pkr), cap: String(r.capacity) } })}>Edit</button>}</td>
        </tr>; })}
      </tbody></table></div>
      <p className="small muted" style={{ marginTop: 10 }}>Price changes apply to new bookings. Capacity can't go below tickets already sold or held.</p>
    </>
  );
}
