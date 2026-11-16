"use client";
import { useEffect, useState, ReactNode } from "react";
import { api } from "@/lib/api";
import Select from "./Select";

const shortDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const matchOptions = (events: AdminEvent[]) => events.map((e) => ({ value: e.id, label: e.name, hint: shortDate(e.days[0]?.starts_at) }));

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
  return <Select ariaLabel="Match" width={340} searchable value={known ? f.eventId : ""} onChange={f.setEventId}
    options={[{ value: "", label: "All matches" }, ...matchOptions(f.events)]} />;
}

export function EventDayPicker({ s, withDay = true }: { s: ReturnType<typeof useAdminEvents>; withDay?: boolean }) {
  return (
    <div className="toolbar">
      <Select ariaLabel="Match" width={340} searchable value={s.eventId} onChange={s.setEventId} options={matchOptions(s.events)} placeholder="Choose a match" />
      {withDay && s.event && s.event.days.length > 1 && (
        <Select ariaLabel="Match day" width={180} value={s.dayId} onChange={s.setDayId}
          options={s.event.days.map((d, i) => ({ value: d.id, label: `Day ${i + 1}`, hint: shortDate(d.starts_at) }))} />)}
    </div>
  );
}

export const Kpi = ({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) => <div className="kpi"><small>{label}</small><b>{value}</b>{sub && <i>{sub}</i>}</div>;
export const Card = ({ title, children }: { title?: string; children: ReactNode }) => <div className="card">{title && <h3 style={{ fontSize: 14, marginBottom: 10 }}>{title}</h3>}{children}</div>;
export const StatusTag = ({ s }: { s: string }) => {
  const good = ["confirmed", "paid", "approved", "admitted", "issued", "published", "online"].includes(s);
  const bad = ["failed", "rejected", "void", "duplicate", "invalid", "offline", "paid_unfulfilled"].includes(s);
  return <span className={`tag ${good ? "" : bad ? "bad" : "warn"}`}>{(s[0]?.toUpperCase() ?? "") + s.slice(1).replace("_", " ")}</span>;
};
export function ErrorNote({ e }: { e: string }) { return e ? <div className="alert err" role="alert">{e}</div> : null; }
