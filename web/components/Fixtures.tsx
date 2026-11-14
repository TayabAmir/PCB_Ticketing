"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { EventSummary } from "@/lib/types";
import { fmtDate, matchStatus, saleState, type MatchStatus } from "@/lib/format";
import { Matchup } from "./Flag";
import { formatLabel, ordinal } from "@/lib/teams";

function span(e: EventSummary) {
  const first = e.days[0]?.starts_at; const last = e.days[e.days.length - 1]?.starts_at;
  if (!first) return "";
  return e.days.length > 1 ? `${fmtDate(first)} to ${fmtDate(last)}` : fmtDate(first);
}
function sub(e: EventSummary) {
  return [e.match_number ? ordinal(e.match_number) : "", formatLabel(e.match_format)].filter(Boolean).join(" ") + (e.series ? ` · ${e.series}` : "");
}

const STATUSES: { v: MatchStatus | "all"; label: string }[] = [{ v: "all", label: "All" }, { v: "live", label: "Live" }, { v: "upcoming", label: "Upcoming" }, { v: "completed", label: "Completed" }];
const ORDER: Record<MatchStatus, number> = { live: 0, upcoming: 1, completed: 2 };

export default function Fixtures({ events }: { events: EventSummary[] }) {
  const [cat, setCat] = useState<"men" | "women">("men");
  const [status, setStatus] = useState<MatchStatus | "all">("all");
  const rows = useMemo(() => events
    .map((e) => ({ e, st: matchStatus(e.days) }))
    .filter((r) => (r.e.category ?? "men") === cat && (status === "all" || r.st === status))
    .sort((a, b) => ORDER[a.st] - ORDER[b.st] || (a.e.days[0]?.starts_at ?? "").localeCompare(b.e.days[0]?.starts_at ?? "")), [events, cat, status]);
  const count = (c: string) => events.filter((e) => (e.category ?? "men") === c).length;

  return (
    <section className="section" id="fixtures">
      <div className="container">
        <h2>Fixtures</h2>
        <div className="filters">
          <div className="tabs" role="tablist" aria-label="Category" style={{ margin: 0 }}>
            {(["men", "women"] as const).map((c) => <button key={c} role="tab" aria-selected={cat === c} className={`tab${cat === c ? " on" : ""}`} onClick={() => setCat(c)}>{c === "men" ? "Men" : "Women"} ({count(c)})</button>)}
          </div>
          <div className="chips" role="tablist" aria-label="Status">
            {STATUSES.map((s) => <button key={s.v} role="tab" aria-selected={status === s.v} className={`chip${status === s.v ? " on" : ""}`} onClick={() => setStatus(s.v)}>{s.v === "live" && <i className="dot" />}{s.label}</button>)}
          </div>
        </div>
        {rows.length === 0 ? <p className="muted">No {status === "all" ? "" : status + " "}{cat === "men" ? "men's" : "women's"} matches to show.</p> : (
          <div className="grid3">
            {rows.map(({ e, st }) => {
              const sale = saleState(e.sale_opens_at, e.sale_closes_at);
              return (
                <Link key={e.id} href={`/matches/${e.id}`} className="card fixture" style={{ color: "inherit" }}>
                  <div className="when">{span(e).toUpperCase()}</div>
                  <h3><Matchup category={e.category} home={e.home_team} away={e.away_team} title={e.name} size={22} /></h3>
                  {sub(e) && <div className="small" style={{ fontWeight: 600 }}>{sub(e)}</div>}
                  <div className="muted small">Gaddafi Stadium, Lahore</div>
                  <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {st === "completed" ? <span className="tag gray">Completed</span>
                      : <>{st === "live" && <span className="tag live">● Live</span>}<span className={`tag${sale.state === "open" ? "" : " warn"}`}>{sale.label}</span></>}
                    {e.requires_cnic && st !== "completed" && <span className="tag warn">CNIC required</span>}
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
