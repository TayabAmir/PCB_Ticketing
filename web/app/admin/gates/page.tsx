"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import Select from "@/components/Select";
import { Card, ErrorNote, StatusTag, useAdminEvents } from "@/components/admin";
import { SkRows } from "@/components/Skeleton";

interface Gate { venue_id: string; id: string; number: number | null; name: string; online: boolean }
interface Op { id: string; email: string; full_name: string; gate_id: string | null; event_day_id: string | null }

export default function GatesStaff() {
  const s = useAdminEvents();
  const [gates, setGates] = useState<Gate[]>([]); const [ops, setOps] = useState<Op[]>([]);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [loaded, setLoaded] = useState(false);
  const [pick, setPick] = useState<Record<string, { gate: string; day: string }>>({});
  const [nf, setNf] = useState({ full_name: "", email: "", password: "" });

  const load = useCallback(async (quiet = false) => {
    try { const [g, o] = await Promise.all([api<Gate[]>("/admin/gates", { quiet }), api<Op[]>("/admin/operators", { quiet })]); setGates(g); setOps(o); }
    catch (e) { setErr((e as Error).message); }
    finally { setLoaded(true); }
  }, []);
  useEffect(() => { void load(); const t = setInterval(() => load(true), 10000); return () => clearInterval(t); }, [load]);

  const days = s.events.flatMap((e) => e.days.map((d, i) => ({ id: d.id, venue: e.venue_id, label: `${e.name}${e.days.length > 1 ? ` · Day ${i + 1}` : ""} · ${new Date(d.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` })));
  const gateName = (id: string | null) => { const g = gates.find((x) => x.id === id); return g ? g.name : "—"; };
  const dayName = (id: string | null) => days.find((d) => d.id === id)?.label ?? "—";
  async function run(fn: () => Promise<unknown>, msg: string) { setErr(""); setOk(""); try { await fn(); setOk(msg); await load(); } catch (e) { setErr((e as Error).message); } }

  async function assign(o: Op) {
    const p = pick[o.id] ?? { gate: o.gate_id ?? "", day: o.event_day_id ?? "" };
    if (!p.gate || !p.day) { setErr("Choose a gate and a match day."); return; }
    await run(() => api("/admin/gate-assignments", { method: "PUT", json: { user_id: o.id, gate_id: p.gate, event_day_id: p.day } }), `${o.email} assigned.`);
  }
  async function createOp(e: React.FormEvent) {
    e.preventDefault();
    await run(() => api("/admin/operators", { method: "POST", json: nf }), `Operator ${nf.email} created. Share the password with them securely.`);
    setNf({ full_name: "", email: "", password: "" });
  }

  return (
    <>
      <h1>Gates and staff</h1><ErrorNote e={err} />{ok && <div className="alert ok">{ok}</div>}
      <Card title="Gate operators">
        <div style={{ overflowX: "auto" }}><table className="t"><thead><tr><th>Operator</th><th>Working at</th><th>Match day</th><th>Change</th></tr></thead><tbody>
          {ops.map((o) => { const p = pick[o.id] ?? { gate: o.gate_id ?? "", day: o.event_day_id ?? "" }; return (
            <tr key={o.id}>
              <td><b>{o.full_name || o.email}</b><div className="small muted">{o.email}</div></td>
              <td>{gateName(o.gate_id)}</td><td className="small">{dayName(o.event_day_id)}</td>
              <td><div className="row-actions">
                <Select ariaLabel={`Match day for ${o.email}`} width={240} placeholder="Match day" searchable value={p.day}
                  onChange={day => setPick({ ...pick, [o.id]: { day, gate: "" } })} options={days.map(d => ({ value: d.id, label: d.label }))} />
                <Select ariaLabel={`Gate for ${o.email}`} width={150} placeholder="Gate" value={p.gate} disabled={!p.day}
                  onChange={gate => setPick({ ...pick, [o.id]: { ...p, gate } })}
                  options={gates.filter(g => g.venue_id === days.find(d => d.id === p.day)?.venue).map(g => ({ value: g.id, label: g.name }))} />
                <button className="btn btn-primary btn-sm" onClick={() => assign(o)}>{o.gate_id ? "Update" : "Assign"}</button>
                {o.gate_id && <button className="btn btn-text-danger btn-sm" onClick={() => run(() => api(`/admin/gate-assignments/${o.id}`, { method: "DELETE" }), `${o.email} unassigned.`)}>Unassign</button>}
              </div></td>
            </tr>); })}
          {!loaded && <SkRows cols={4} rows={5} />}
          {loaded && ops.length === 0 && <tr><td colSpan={4} className="muted">No gate operators yet. Create one below.</td></tr>}
        </tbody></table></div>
      </Card>
      <div className="row2" style={{ marginTop: 14 }}>
        <Card title="Create gate operator">
          <form onSubmit={createOp}>
            <label className="field"><span>Full name</span><input className="input" required value={nf.full_name} onChange={(e) => setNf({ ...nf, full_name: e.target.value })} /></label>
            <label className="field"><span>Email</span><input className="input" type="email" required value={nf.email} onChange={(e) => setNf({ ...nf, email: e.target.value })} /></label>
            <label className="field"><span>Temporary password (at least 8 characters)</span><input className="input" type="text" required minLength={8} autoComplete="off" value={nf.password} onChange={(e) => setNf({ ...nf, password: e.target.value })} /></label>
            <button className="btn btn-primary">Create operator</button>
          </form>
        </Card>
        <Card title="Gates">
          <table className="t"><thead><tr><th>Gate</th><th>Scanner</th></tr></thead><tbody>
            {gates.map((g) => <tr key={g.id}><td>{g.name}</td><td><StatusTag s={g.online ? "online" : "offline"} /></td></tr>)}
            {!loaded && <SkRows cols={2} rows={5} />}
          </tbody></table>
        </Card>
      </div>
    </>
  );
}
