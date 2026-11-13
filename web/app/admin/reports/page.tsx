"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { pkr } from "@/lib/format";
import { Card, ErrorNote, EventDayPicker, Kpi, useAdminEvents } from "@/components/admin";

interface Row { event_day_id: string; enclosure: string; category: string; price_pkr: number; capacity: number; sold: number; reserved: number; available: number; revenue_pkr: number; refunded_pkr: number }
export default function Reports() {
  const s = useAdminEvents();
  const [rows, setRows] = useState<Row[]>([]); const [tot, setTot] = useState<{ sold: number; capacity: number; revenue_pkr: number; refunded_pkr: number } | null>(null);
  const [att, setAtt] = useState<{ tickets_valid: number; attended: number } | null>(null); const [err, setErr] = useState("");
  useEffect(() => {
    if (!s.eventId) return;
    api<{ rows: Row[]; totals: typeof tot }>(`/admin/reports/sales?event_id=${s.eventId}`).then((r) => { setRows(r.rows.filter((x) => x.event_day_id === s.dayId)); setTot(r.totals); }).catch((e) => setErr(e.message));
    if (s.dayId) api<{ tickets_valid: number; attended: number }>(`/admin/attendance?event_day_id=${s.dayId}`).then(setAtt).catch(() => {});
  }, [s.eventId, s.dayId]);
  return (
    <>
      <h1>Reports</h1><ErrorNote e={err} /><EventDayPicker s={s} />
      <div className="kpis">
        <Kpi label="Net revenue (match)" value={pkr(tot?.revenue_pkr ?? 0)} /><Kpi label="Refunded" value={pkr(tot?.refunded_pkr ?? 0)} />
        <Kpi label="Valid tickets (day)" value={att?.tickets_valid ?? 0} /><Kpi label="Attended (day)" value={att?.attended ?? 0} sub={att && att.tickets_valid ? `${Math.round((att.attended / att.tickets_valid) * 100)}% of valid` : undefined} />
      </div>
      <Card title="Sales by stand (selected day)"><table className="t"><thead><tr><th>Stand</th><th>Type</th><th>Price</th><th>Capacity</th><th>Sold</th><th>Held</th><th>Available</th><th>Revenue</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.enclosure}><td><b>{r.enclosure}</b></td><td>{r.category}</td><td>{pkr(r.price_pkr)}</td><td>{r.capacity}</td><td>{r.sold}</td><td>{r.reserved}</td><td>{r.available}</td><td>{pkr(r.revenue_pkr)}</td></tr>)}
      </tbody></table></Card>
    </>
  );
}
