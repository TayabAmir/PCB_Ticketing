"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtTime } from "@/lib/format";
import { Card, ErrorNote, EventDayPicker, Kpi, StatusTag, useAdminEvents } from "@/components/admin";
import { Busy, SkKpis, SkRows } from "@/components/Skeleton";

interface Live { valid_tickets: number; inside: number; entry_per_min: number; rejected: number; rejected_by_type: Record<string, number>; gates_online: number; gates_staffed: number;
  gates: { id: string; number: number | null; name: string; entered: number; online: boolean; staffed: boolean }[]; recent: { at: string; gate: number | string; result: string; holder: string | null }[] }

export default function LivePage() {
  const s = useAdminEvents();
  const [d, setD] = useState<Live | null>(null); const [err, setErr] = useState(""); const [forDay, setForDay] = useState("");
  useEffect(() => {
    if (!s.dayId) return;
    const day = s.dayId;
    const load = (quiet = false) => api<Live>(`/admin/live?event_day_id=${day}`, { quiet }).then((x) => { setD(x); setForDay(day); setErr(""); }).catch((e) => setErr(e.message));
    void load(); const t = setInterval(() => load(true), 5000); return () => clearInterval(t);
  }, [s.dayId]);
  return (
    <>
      <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>Live matchday <span className="livedot">LIVE</span></h1>
      <ErrorNote e={err} />
      <EventDayPicker s={s} />
      {!d && !err && <><Busy label="Loading live numbers" /><SkKpis />
        <div className="row2" aria-hidden="true">
          <Card title="Recent scans"><table className="t"><tbody><SkRows cols={4} rows={8} /></tbody></table></Card>
          <Card title="Entry by gate"><table className="t"><tbody><SkRows cols={3} rows={8} /></tbody></table></Card>
        </div></>}
      {d && <div className={forDay !== s.dayId ? "stale" : "fade-in"}>
        <div className="kpis">
          <Kpi label="Inside the ground" value={d.inside.toLocaleString()} sub={`of ${d.valid_tickets.toLocaleString()} valid tickets`} />
          <Kpi label="Entry rate" value={`${d.entry_per_min}/min`} sub="last 5 minutes" />
          <Kpi label="Rejected scans" value={d.rejected} sub={Object.entries(d.rejected_by_type).map(([k, v]) => `${v} ${k.replace("_", " ")}`).join(", ") || "none"} />
          <Kpi label="Gates online" value={`${d.gates_online} / ${d.gates_staffed}`} sub="staffed gates seen in last minute" />
        </div>
        <div className="row2">
          <Card title="Recent scans">
            <table className="t"><thead><tr><th>Time</th><th>Gate</th><th>Result</th><th>Holder</th></tr></thead><tbody>
              {d.recent.map((r, i) => <tr key={i}><td>{fmtTime(r.at)}</td><td>{r.gate}</td><td><StatusTag s={r.result} /></td><td>{r.holder ?? "—"}</td></tr>)}
              {d.recent.length === 0 && <tr><td colSpan={4} className="muted">No scans yet.</td></tr>}
            </tbody></table>
          </Card>
          <Card title="Entry by gate">
            <table className="t"><thead><tr><th>Gate</th><th>Entered</th><th>Status</th></tr></thead><tbody>
              {d.gates.filter((g) => g.staffed || g.entered > 0).map((g) => <tr key={g.id}><td>{g.number ?? g.name}</td><td>{g.entered.toLocaleString()}</td><td><StatusTag s={g.online ? "online" : "offline"} /></td></tr>)}
              {d.gates.every((g) => !g.staffed && g.entered === 0) && <tr><td colSpan={3} className="muted">No gates assigned to this day.</td></tr>}
            </tbody></table>
          </Card>
        </div>
      </div>}
    </>
  );
}
