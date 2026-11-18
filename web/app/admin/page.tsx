"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { SiteInfo } from "@/lib/types";
import { pkr } from "@/lib/format";
import TrendChart, { trendSummary } from "@/components/TrendChart";
import { Card, ErrorNote, EventDayPicker, Kpi, useAdminEvents } from "@/components/admin";
import { Sk, SkKpis, SkLines } from "@/components/Skeleton";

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
  const [pending, setPending] = useState(0); const [refunds, setRefunds] = useState(0); const [err, setErr] = useState(""); const [forId, setForId] = useState("");
  useEffect(() => {
    if (!s.eventId) return;
    Promise.all([api<Sales>(`/admin/reports/sales?event_id=${s.eventId}`), api<Line[]>(`/admin/reports/sales-timeline?event_id=${s.eventId}`), api<{ by_status: Record<string, number> }>(`/admin/payments?limit=1&event_id=${s.eventId}`), api<{ status: string }[]>(`/admin/refunds?event_id=${s.eventId}`)])
      .then(([a, b, c, d]) => { setForId(s.eventId); setSales(a); setLine(b.slice(-14)); setPending(c.by_status.initiated ?? 0); setRefunds(d.filter((r) => r.status === "requested").length); })
      .catch((e) => setErr(e.message));
  }, [s.eventId]);

  const byCat = Object.values((sales?.rows ?? []).reduce<Record<string, { name: string; cap: number; sold: number }>>((m, r) => { (m[r.category] ||= { name: r.category, cap: 0, sold: 0 }); m[r.category].cap += r.capacity; m[r.category].sold += r.sold + r.reserved; return m; }, {}));
  const trend = trendSummary(line);
  return (
    <>
      <h1>Overview</h1>
      {demo && <p><button className="btn btn-outline" onClick={resetDemo}>Reset demo data</button> <span className="muted small">Demo mode only. Clears all sales and reloads the sample matches.</span></p>}
      {demo && <p><button className="btn btn-outline" onClick={startSale}>Start sale in 1 minute</button> <span className="muted small">Demo mode only. For recording the live countdown.</span></p>}
      {demo && <p><button className="btn btn-outline" onClick={crowd}>Simulate crowd entering</button> <span className="muted small">Demo mode only. Lets a few hundred fans through today's gates so the Live page moves.</span></p>}
      {note && <div className="alert ok">{note}</div>}
      <ErrorNote e={err} />
      <EventDayPicker s={s} withDay={false} />
      {!sales ? <><SkKpis /><div className="row2"><div className="card"><Sk w={220} h={16} /><Sk w={90} h={10} style={{ margin: "8px 0 20px" }} /><Sk h={200} r={8} /></div><div className="card"><Sk w={180} h={16} style={{ marginBottom: 18 }} /><SkLines n={8} /></div></div></> : <div className={forId !== s.eventId ? "stale" : "fade-in"}>
      <div className="kpis">
        <Kpi label="Revenue" value={pkr(sales?.totals.revenue_pkr ?? 0)} sub={sales?.totals.refunded_pkr ? `${pkr(sales.totals.refunded_pkr)} refunded` : undefined} />
        <Kpi label="Tickets sold" value={(sales?.totals.sold ?? 0).toLocaleString()} sub={`of ${(sales?.totals.capacity ?? 0).toLocaleString()}`} />
        <Kpi label="Pending payments" value={pending} sub="awaiting payment" />
        <Kpi label="Refund requests" value={refunds} sub="needs review" />
      </div>
      <div className="row2">
        <div className="card trend">
          <div className="trend-head">
            <div><h3>Tickets confirmed per day</h3><span className="muted small">Last {line.length || 14} days</span></div>
            {line.length > 0 && <div className="trend-sum"><b className="num">{trend.total.toLocaleString()}</b>
              {trend.change !== null && <span className={trend.change >= 0 ? "up" : "down"}>{trend.change >= 0 ? "▲" : "▼"} {Math.abs(trend.change)}% vs previous 7 days</span>}</div>}
          </div>
          {line.length === 0 ? <p className="muted small">No confirmed sales for this match yet.</p> : <TrendChart data={line} />}
        </div>
        <Card title="Fill rate by stand type">
          {byCat.map((c) => { const pct = c.cap ? Math.round((c.sold / c.cap) * 100) : 0; return (
            <div key={c.name} style={{ marginBottom: 8 }}><div className="small" style={{ display: "flex", justifyContent: "space-between", gap: 8, whiteSpace: "nowrap" }}><span>{c.name}</span><span className="muted">{c.sold.toLocaleString()} of {c.cap.toLocaleString()} · <b style={{ color: "var(--g900)" }}>{pct}%</b></span></div><div className="bar"><i style={{ width: `${pct}%` }} /></div></div>); })}
        </Card>
      </div>
      </div>}
    </>
  );
}
