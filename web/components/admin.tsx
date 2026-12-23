"use client";
import { useEffect, useState, ReactNode } from "react";
import { api } from "@/lib/api";
import Select from "./Select";
import { Sk } from "./Skeleton";

const shortDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const matchOptions = (events: AdminEvent[]) => events.map((e) => ({ value: e.id, label: e.name, hint: shortDate(e.days[0]?.starts_at) }));

const byDate = (l: AdminEvent[]) => [...l].sort((a, b) => (a.days[0]?.starts_at ?? "").localeCompare(b.days[0]?.starts_at ?? ""));  // soonest first
/** The match an admin most likely wants: one being played today, else the latest one that started in the past week
 * (it may still be going on or just finished), else the next one coming up. */
export function defaultMatch(events: AdminEvent[]): AdminEvent | undefined {
  const now = Date.now(), day = 864e5, start = (e: AdminEvent) => Date.parse(e.days[0]?.starts_at ?? "");
  const end = (e: AdminEvent) => Date.parse(e.days[e.days.length - 1]?.starts_at ?? "") + day;
  return events.find((e) => start(e) <= now && now < end(e))
    ?? [...events].reverse().find((e) => start(e) <= now && now - start(e) < 7 * day)
    ?? events.find((e) => start(e) > now) ?? events[0];
}

export interface AdminEvent { venue_id: string; id: string; name: string; published: boolean; requires_cnic: boolean; days: { id: string; starts_at: string }[] }

export function useAdminEvents() {
  const [events, setEvents] = useState<AdminEvent[]>([]); const [loaded, setLoaded] = useState(false);
  const [eventId, setEventId] = useState(""); const [dayId, setDayId] = useState("");
  const reload = () => api<AdminEvent[]>("/admin/events").then((list) => {
    const e = byDate(list);
    setEvents(e); setLoaded(true); setEventId((cur) => cur || defaultMatch(e)?.id || "");
  });
  useEffect(() => { void reload(); }, []);
  useEffect(() => { const ev = events.find((e) => e.id === eventId); setDayId((cur) => (ev?.days.some((d) => d.id === cur) ? cur : ev?.days[0]?.id ?? "")); }, [eventId, events]);
  return { events, loaded, eventId, setEventId, dayId, setDayId, reload, event: events.find((e) => e.id === eventId) };
}

/** "All matches" filter shared by the list tabs. The choice is remembered while moving between tabs. */
const MATCH_KEY = "pcb_admin_match";
export function useMatchFilter() {
  const [events, setEvents] = useState<AdminEvent[] | null>(null); const [eventId, setId] = useState(""); const [ready, setReady] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = sessionStorage.getItem(MATCH_KEY); setId(saved ?? ""); } catch { /* storage unavailable */ }
    if (saved !== null) setReady(true);  // a choice from earlier this visit: lists can load straight away
    api<AdminEvent[]>("/admin/events").then((l) => {
      const e = byDate(l); setEvents(e);
      if (saved === null) setId(defaultMatch(e)?.id ?? "");  // nothing picked yet this visit: start on the current match
      setReady(true);
    }).catch(() => { setEvents([]); setReady(true); });
  }, []);
  const setEventId = (v: string) => { setId(v); try { sessionStorage.setItem(MATCH_KEY, v); } catch { /* ignore */ } };
  return { events: events ?? [], loaded: events !== null, ready, eventId, setEventId, param: eventId ? `event_id=${encodeURIComponent(eventId)}` : "" };
}
export function MatchFilter({ f }: { f: ReturnType<typeof useMatchFilter> }) {
  if (!f.loaded) return <Sk w={340} h={40} r={8} />;
  const known = !f.eventId || f.events.length === 0 || f.events.some((e) => e.id === f.eventId);
  return <Select ariaLabel="Match" width={340} searchable value={known ? f.eventId : ""} onChange={f.setEventId}
    options={[{ value: "", label: "All matches" }, ...matchOptions(f.events)]} />;
}

export function EventDayPicker({ s, withDay = true }: { s: ReturnType<typeof useAdminEvents>; withDay?: boolean }) {
  if (!s.loaded) return <div className="toolbar" aria-hidden="true"><Sk w={340} h={40} r={8} /></div>;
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
