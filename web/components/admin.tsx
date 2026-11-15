"use client";
import { useEffect, useState, ReactNode } from "react";
import { api } from "@/lib/api";

export interface AdminEvent { id: string; name: string; published: boolean; requires_cnic: boolean; days: { id: string; starts_at: string }[] }

export function useAdminEvents() {
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [eventId, setEventId] = useState(""); const [dayId, setDayId] = useState("");
  const reload = () => api<AdminEvent[]>("/admin/events").then((list) => {
    const e = [...list].sort((a, b) => (a.days[0]?.starts_at ?? "").localeCompare(b.days[0]?.starts_at ?? ""));  // soonest first
    const today = new Date().toISOString().slice(0, 10);
    const current = e.find((x) => (x.days[x.days.length - 1]?.starts_at ?? "").slice(0, 10) >= today) ?? e[0];  // the match under way, else the next one
    setEvents(e); setEventId((cur) => cur || current?.id || "");
  });
  useEffect(() => { void reload(); }, []);
  useEffect(() => { const ev = events.find((e) => e.id === eventId); setDayId((cur) => (ev?.days.some((d) => d.id === cur) ? cur : ev?.days[0]?.id ?? "")); }, [eventId, events]);
  return { events, eventId, setEventId, dayId, setDayId, reload, event: events.find((e) => e.id === eventId) };
}

/** "All matches" filter shared by the list tabs. The choice is remembered while moving between tabs. */
const MATCH_KEY = "pcb_admin_match";
export function useMatchFilter() {
  const [events, setEvents] = useState<AdminEvent[]>([]); const [eventId, setId] = useState("");
  useEffect(() => {
    try { setId(sessionStorage.getItem(MATCH_KEY) ?? ""); } catch { /* storage unavailable: start with all matches */ }
    api<AdminEvent[]>("/admin/events").then((l) => setEvents([...l].sort((a, b) => (a.days[0]?.starts_at ?? "").localeCompare(b.days[0]?.starts_at ?? "")))).catch(() => {});
  }, []);
  const setEventId = (v: string) => { setId(v); try { sessionStorage.setItem(MATCH_KEY, v); } catch { /* ignore */ } };
  return { events, eventId, setEventId, param: eventId ? `event_id=${encodeURIComponent(eventId)}` : "" };
}
export function MatchFilter({ f }: { f: ReturnType<typeof useMatchFilter> }) {
  const known = !f.eventId || f.events.length === 0 || f.events.some((e) => e.id === f.eventId);
  return (
    <select className="input" style={{ width: "auto", maxWidth: 320 }} aria-label="Match" value={known ? f.eventId : ""} onChange={(e) => f.setEventId(e.target.value)}>
      <option value="">All matches</option>{f.events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
    </select>
  );
}

export function EventDayPicker({ s, withDay = true }: { s: ReturnType<typeof useAdminEvents>; withDay?: boolean }) {
  return (
    <div className="toolbar">
      <select className="input" style={{ width: "auto" }} aria-label="Match" value={s.eventId} onChange={(e) => s.setEventId(e.target.value)}>
        {s.events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      {withDay && s.event && s.event.days.length > 0 && (
        <select className="input" style={{ width: "auto" }} aria-label="Match day" value={s.dayId} onChange={(e) => s.setDayId(e.target.value)}>
          {s.event.days.map((d, i) => <option key={d.id} value={d.id}>Day {i + 1} · {new Date(d.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</option>)}
        </select>)}
    </div>
  );
}

export const Kpi = ({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) => <div className="kpi"><small>{label}</small><b>{value}</b>{sub && <i>{sub}</i>}</div>;
export const Card = ({ title, children }: { title?: string; children: ReactNode }) => <div className="card">{title && <h3 style={{ fontSize: 14, marginBottom: 10 }}>{title}</h3>}{children}</div>;
export const StatusTag = ({ s }: { s: string }) => {
  const good = ["confirmed", "paid", "approved", "admitted", "issued", "published", "online"].includes(s);
  const bad = ["failed", "rejected", "void", "duplicate", "invalid", "offline", "paid_unfulfilled"].includes(s);
  return <span className={`tag ${good ? "" : bad ? "bad" : "warn"}`}>{s.replace("_", " ")}</span>;
};
export function ErrorNote({ e }: { e: string }) { return e ? <div className="alert err" role="alert">{e}</div> : null; }
