import Link from "next/link";
import { serverApi } from "@/lib/api";
import type { EventSummary } from "@/lib/types";
import { fmtDate, saleState } from "@/lib/format";

export const dynamic = "force-dynamic";

function span(e: EventSummary) {
  const first = e.days[0]?.starts_at; const last = e.days[e.days.length - 1]?.starts_at;
  if (!first) return "";
  return e.days.length > 1 ? `${fmtDate(first)} to ${fmtDate(last)}` : fmtDate(first);
}

export default async function Home() {
  const events = (await serverApi<EventSummary[]>("/events")) ?? [];
  const featured = events[0];
  return (
    <main>
      <section className="hero">
        <div className="container row">
          {featured ? (
            <>
              <div>
                <div className="eyebrow">FEATURED MATCH</div>
                <h1>{featured.name}</h1>
                <div className="meta">{span(featured)} · Gaddafi Stadium, Lahore</div>
                <div style={{ marginTop: 20, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <Link href={`/matches/${featured.id}`} className="btn btn-white">{saleState(featured.sale_opens_at, featured.sale_closes_at).state === "open" ? "Buy tickets" : "View match"}</Link>
                  {saleState(featured.sale_opens_at, featured.sale_closes_at).state !== "open" && <span className="tag" style={{ alignSelf: "center" }}>{saleState(featured.sale_opens_at, featured.sale_closes_at).label}</span>}
                  {featured.requires_cnic && <span className="tag" style={{ alignSelf: "center" }}>CNIC required</span>}
                </div>
              </div>
            </>
          ) : (
            <div><div className="eyebrow">PAKISTAN CRICKET BOARD</div><h1>Official match tickets</h1><div className="meta">No matches are on sale right now. Check back soon.</div></div>
          )}
        </div>
      </section>
      <section className="section" id="fixtures">
        <div className="container">
          <h2>Upcoming fixtures</h2>
          {events.length === 0 ? <p className="muted">No fixtures published yet.</p> : (
            <div className="grid3">
              {events.map((e) => (
                <Link key={e.id} href={`/matches/${e.id}`} className="card fixture" style={{ color: "inherit" }}>
                  <div className="when">{span(e).toUpperCase()}</div>
                  <h3>{e.name}</h3>
                  <div className="muted small">Gaddafi Stadium, Lahore</div>
                  <div style={{ marginTop: 10, display: "flex", gap: 6 }}>
                    <span className={`tag${saleState(e.sale_opens_at, e.sale_closes_at).state === "open" ? "" : " warn"}`}>{saleState(e.sale_opens_at, e.sale_closes_at).label}</span>
                    {e.requires_cnic && <span className="tag warn">CNIC required</span>}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
