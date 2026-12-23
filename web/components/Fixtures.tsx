"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { EventSummary } from "@/lib/types";
import { fmtDate, fmtTime, matchStatus, saleState, type MatchStatus } from "@/lib/format";
import { Flag } from "./Flag";
import { useNow } from "@/lib/useNow";
import { formatLabel, ordinal, teamName } from "@/lib/teams";

function span(e: EventSummary) {
  const first = e.days[0]?.starts_at; const last = e.days[e.days.length - 1]?.starts_at;
  if (!first) return "";
  return e.days.length > 1 ? `${fmtDate(first)} to ${fmtDate(last)}` : fmtDate(first);
}
function sub(e: EventSummary) {
  return [e.match_number ? ordinal(e.match_number) : "", formatLabel(e.match_format)].filter(Boolean).join(" ") + (e.series ? ` · ${e.series}` : "");
}

const STATUSES: { v: MatchStatus | "all"; label: string }[] = [{ v: "all", label: "All" }, { v: "ongoing", label: "Ongoing" }, { v: "upcoming", label: "Upcoming" }, { v: "completed", label: "Completed" }];
const ORDER: Record<MatchStatus, number> = { ongoing: 0, upcoming: 1, completed: 2 };

export default function Fixtures({ events }: { events: EventSummary[] }) {
  const [cat, setCat] = useState<"men" | "women">("men");
  const [venueId, setVenueId] = useState("");
  const venues = Array.from(new Map(events.map(e => [e.venue_id, [e.venue, e.city].filter(Boolean).join(", ")])).entries());
  const [status, setStatus] = useState<MatchStatus | "all">("all");
  const moments = useMemo(() => events.flatMap((e) => [e.sale_opens_at, e.sale_closes_at]), [events]);
  const openings = useMemo(() => events.map((e) => e.sale_opens_at), [events]);
  const now = useNow(moments, openings);
  const rows = useMemo(() => events
    .filter(e => !venueId || e.venue_id === venueId)
    .map((e) => ({ e, st: matchStatus(e.days, new Date(now)) }))
    .filter((r) => (r.e.category ?? "men") === cat && (status === "all" || r.st === status))
    .sort((a, b) => ORDER[a.st] - ORDER[b.st] || (a.e.days[0]?.starts_at ?? "").localeCompare(b.e.days[0]?.starts_at ?? "")), [events, cat, status, now, venueId]);
  const count = (c: string) => events.filter((e) => (!venueId || e.venue_id === venueId) && (e.category ?? "men") === c).length;

  return (
    <section className="section" id="fixtures">
      <div className="container">
        <h2>Fixtures</h2>
        <div className="filters">
          {venues.length > 1 && <label>Venue <select className="input" value={venueId} onChange={e => setVenueId(e.target.value)}>
            <option value="">All venues</option>{venues.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
          <div className="tabs" role="tablist" aria-label="Category" style={{ margin: 0 }}>
            {(["men", "women"] as const).map((c) => <button key={c} role="tab" aria-selected={cat === c} className={`tab${cat === c ? " on" : ""}`} onClick={() => setCat(c)}>{c === "men" ? "Men" : "Women"} ({count(c)})</button>)}
          </div>
          <div className="chips" role="tablist" aria-label="Status">
            {STATUSES.map((s) => <button key={s.v} role="tab" aria-selected={status === s.v} className={`chip${status === s.v ? " on" : ""}`} onClick={() => setStatus(s.v)}>{s.label}</button>)}
          </div>
        </div>
        {rows.length === 0 ? <p className="muted">No {status === "all" ? "" : status + " "}{cat === "men" ? "men's" : "women's"} matches to show.</p> : (
          <div className="fx-list">
            {rows.map(({ e, st }) => {
              const sale = saleState(e.sale_opens_at, e.sale_closes_at, now);
              const women = e.category === "women";
              const sfx = women ? " Women" : " Men";
              const first = e.days[0]?.starts_at;
              const pill = st === "ongoing" ? "Ongoing" : st === "completed" ? "Completed" : "Upcoming";
              return (
                <Link key={e.id} href={`/matches/${e.id}`} className="fx-card">
                  <div className="fx-top">
                    <div className="fx-date">{span(e)}</div>
                    {e.home_team && e.away_team ? (
                      <div className="fx-teams">
                        <div className="fx-team home"><span className="nm">{teamName(e.home_team)}{sfx}</span><Flag code={e.home_team} size={44} /></div>
                        <span className={`fx-pill ${st}`}>{pill}</span>
                        <div className="fx-team away"><Flag code={e.away_team} size={44} /><span className="nm">{teamName(e.away_team)}{sfx}</span></div>
                      </div>
                    ) : <div className="fx-teams"><div className="fx-team"><span className="nm">{e.name}</span></div><span className={`fx-pill ${st}`}>{pill}</span></div>}
                    {first && <div className="fx-time">{fmtTime(first)} Pakistan time</div>}
                  </div>
                  <div className="fx-bottom">
                    <div className="fx-info">
                      <div>{e.series || (e.home_team && e.away_team ? `${teamName(e.home_team)} v ${teamName(e.away_team)}` : e.name)}{` - ${women ? "Women" : "Men"}`}{sub(e).split(" · ")[0] ? ` · ${sub(e).split(" · ")[0]}` : ""}</div>
                      <div>{e.venue}{e.city ? `, ${e.city}` : ""}{e.requires_cnic && st !== "completed" ? " · CNIC required" : ""}</div>
                    </div>
                    {st !== "completed" && <span className={`fx-btn${sale.state === "open" ? "" : " off"}`}>{sale.state === "open" ? "Buy Tickets" : sale.label}</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
