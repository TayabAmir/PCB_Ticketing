"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { SiteInfo } from "@/lib/types";
import { pkr } from "@/lib/format";
import { Card, ErrorNote, EventDayPicker, Kpi, useAdminEvents } from "@/components/admin";

interface Sales { rows: { category: string; capacity: number; sold: number; reserved: number; revenue_pkr: number }[]; totals: { capacity: number; sold: number; revenue_pkr: number; refunded_pkr: number } }
interface Line { date: string; tickets: number; revenue_pkr: number }

export default function Overview() {
  const s = useAdminEvents();
  const [sales, setSales] = useState<Sales | null>(null); const [line, setLine] = useState<Line[]>([]);
  const [demo, setDemo] = useState(false);
  useEffect(() => { api<SiteInfo>("/site").then((x) => setDemo(!!x.demo_mode)).catch(() => {}); }, []);
  const resetDemo = async () => {
    if (!confirm("Delete all sales and matches and reload the sample data?")) return;
    try { await api("/admin/demo/reset", { method: "POST" }); location.reload(); } catch (e) { setErr((e as Error).message); }
  };
  const [note, setNote] = useState("");
  const startSale = async () => {
    try { const r = await api<{ name: string }>("/admin/demo/sale-in-a-minute", { method: "POST" }); setNote(`${r.name} opens for sale in 1 minute. Open the Fixtures page to watch the countdown.`); setErr(""); } catch (e) { setErr((e as Error).message); }
  };
  const crowd = async () => {
    try { const r = await api<{ admitted: number }>("/admin/demo/crowd-entering", { method: "POST" }); setNote(`${r.admitted} more fans went through the gates. Open the Live page.`); setErr(""); } catch (e) { setErr((e as Error).message); }
  };
  const [pending, setPending] = useState(0); const [refunds, setRefunds] = useState(0); const [err, setErr] = useState("");
  useEffect(() => {
    if (!s.eventId) return;
    Promise.all([api<Sales>(`/admin/reports/sales?event_id=${s.eventId}`), api<Line[]>(`/admin/reports/sales-timeline?event_id=${s.eventId}`), api<{ by_status: Record<string, number> }>(`/admin/payments?limit=1&event_id=${s.eventId}`), api<{ status: string }[]>(`/admin/refunds?event_id=${s.eventId}`)])
      .then(([a, b, c, d]) => { setSales(a); setLine(b.slice(-14)); setPending(c.by_status.initiated ?? 0); setRefunds(d.filter((r) => r.status === "requested").length); })
      .catch((e) => setErr(e.message));
  }, [s.eventId]);

  const byCat = Object.values((sales?.rows ?? []).reduce<Record<string, { name: string; cap: number; sold: number }>>((m, r) => { (m[r.category] ||= { name: r.category, cap: 0, sold: 0 }); m[r.category].cap += r.capacity; m[r.category].sold += r.sold + r.reserved; return m; }, {}));
  const max = Math.max(1, ...line.map((l) => l.tickets));
  return (
    <>
      <h1>Overview</h1>
      {demo && <p><button className="btn btn-outline" onClick={resetDemo}>Reset demo data</button> <span className="muted small">Demo mode only. Clears all sales and reloads the sample matches.</span></p>}
      {demo && <p><button className="btn btn-outline" onClick={startSale}>Start sale in 1 minute</button> <span className="muted small">Demo mode only. For recording the live countdown.</span></p>}
      {demo && <p><button className="btn btn-outline" onClick={crowd}>Simulate crowd entering</button> <span className="muted small">Demo mode only. Lets a few hundred fans through today's gates so the Live page moves.</span></p>}
      {note && <div className="alert ok">{note}</div>}
      <ErrorNote e={err} />
      <EventDayPicker s={s} withDay={false} />
      <div className="kpis">
        <Kpi label="Revenue" value={pkr(sales?.totals.revenue_pkr ?? 0)} sub={sales?.totals.refunded_pkr ? `${pkr(sales.totals.refunded_pkr)} refunded` : undefined} />
        <Kpi label="Tickets sold" value={(sales?.totals.sold ?? 0).toLocaleString()} sub={`of ${(sales?.totals.capacity ?? 0).toLocaleString()}`} />
        <Kpi label="Pending payments" value={pending} sub="awaiting payment" />
        <Kpi label="Refund requests" value={refunds} sub="needs review" />
      </div>
      <div className="row2">
        <Card title="Tickets confirmed per day (last 14 days)">
          {line.length === 0 ? <p className="muted small">No confirmed sales for this match yet.</p> :
            <div style={{ display: "flex", gap: 6 }}>
              {line.map((l, i) => <div key={l.date} style={{ flex: 1, minWidth: 0, textAlign: "center" }} title={`${l.date}: ${l.tickets} tickets, ${pkr(l.revenue_pkr)}`}>
                <div style={{ height: 130, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                  <div className="small muted" style={{ fontSize: 11, marginBottom: 2 }}>{l.tickets.toLocaleString()}</div>
                  <div style={{ background: "var(--g700)", height: Math.max(4, (l.tickets / max) * 100), borderRadius: 3 }} />
                </div>
                <div className="small muted" style={{ marginTop: 4, fontSize: 11, whiteSpace: "nowrap" }}>{i === 0 || l.date.slice(5, 7) !== line[i - 1].date.slice(5, 7) ? new Date(l.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : new Date(l.date).getDate()}</div></div>)}
            </div>}
        </Card>
        <Card title="Fill rate by stand type">
          {byCat.map((c) => { const pct = c.cap ? Math.round((c.sold / c.cap) * 100) : 0; return (
            <div key={c.name} style={{ marginBottom: 8 }}><div className="small" style={{ display: "flex", justifyContent: "space-between", gap: 8, whiteSpace: "nowrap" }}><span>{c.name}</span><span className="muted">{c.sold.toLocaleString()} of {c.cap.toLocaleString()} · <b style={{ color: "var(--g900)" }}>{pct}%</b></span></div><div className="bar"><i style={{ width: `${pct}%` }} /></div></div>); })}
        </Card>
      </div>
    </>
  );
}
