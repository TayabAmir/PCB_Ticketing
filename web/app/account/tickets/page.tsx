"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, apiDownload } from "@/lib/api";
import { fmtDate, fmtTime, matchStatus, pkr } from "@/lib/format";
import type { Booking, Ticket } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import { Matchup } from "@/components/Flag";
import TicketStub from "@/components/TicketStub";
import { Busy, Sk } from "@/components/Skeleton";

const STATUS: Record<string, [string, string]> = {
  confirmed: ["Confirmed", ""], pending: ["Awaiting payment", "warn"], expired: ["Expired", "gray"],
  cancelled: ["Cancelled", "gray"], refunded: ["Refunded", "gray"],
};

export default function MyTickets() {
  const { me, ready } = useAuth();
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [view, setView] = useState<"upcoming" | "past">("upcoming");
  const [refunded, setRefunded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try { const [b, t] = await Promise.all([api<Booking[]>("/bookings"), api<Ticket[]>("/tickets")]); setBookings(b); setTickets(t); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { if (ready && !me) router.push("/login?next=/account/tickets"); else if (me) void load(); }, [ready, me, router, load]);

  async function pdf(id: string) {
    setBusy(`pdf${id}`);
    try { await apiDownload(`/bookings/${id}/tickets.pdf`, "pcb-tickets.pdf"); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  }
  async function refund(id: string) {
    setErr(""); setMsg(""); setBusy(`ref${id}`);
    try { await api(`/bookings/${id}/refund-request?reason=${encodeURIComponent("Requested by customer")}`, { method: "POST" }); setRefunded((r) => ({ ...r, [id]: true })); setMsg("Refund requested. We'll review it and email you."); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  }

  const groups = useMemo(() => {
    const rows = (bookings ?? []).map((b) => {
      const ts = tickets.filter((t) => t.booking_id === b.id);
      const when = b.event?.starts_at ?? ts[0]?.starts_at ?? "";
      const past = when ? matchStatus([{ starts_at: when }]) === "completed" : false;
      return { b, ts, when, past };
    });
    const up = rows.filter((r) => !r.past).sort((a, z) => a.when.localeCompare(z.when));
    const past = rows.filter((r) => r.past).sort((a, z) => z.when.localeCompare(a.when));
    return { upcoming: up, past };
  }, [bookings, tickets]);
  const shown = groups[view];

  return (
    <main>
      <div className="pagehead"><div className="container pagehead-row">
        <div><div className="eyebrow">Your account</div><h1>My tickets</h1></div>
        {bookings && <div className="seg-tabs" role="tablist" aria-label="Show bookings">
          {(["upcoming", "past"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{v === "upcoming" ? "Upcoming" : "Past"} <span>{groups[v].length}</span></button>)}
        </div>}
      </div></div>
      <div className="container section">
        {err && <div className="alert err" role="alert">{err}</div>}
        {msg && <div className="alert ok" role="status">{msg}</div>}
        {!bookings && !err && <div className="bk-list" aria-busy="true"><Busy label="Loading your tickets" />{[0, 1].map((i) => (
          <div key={i} className="bk" aria-hidden="true">
            <div className="bk-head"><div><Sk w="min(340px, 70%)" h={20} /><Sk w="min(260px, 55%)" h={12} style={{ marginTop: 10 }} /></div><Sk w={130} h={32} r={8} />
              <div className="bk-facts">{[0, 1, 2, 3].map((j) => <div key={j}><Sk w={50} h={9} /><Sk w={80} h={13} style={{ marginTop: 6 }} /></div>)}</div></div>
            <div style={{ padding: "20px 22px" }}><Sk h={150} r={12} /></div>
          </div>))}</div>}
        {bookings && shown.length === 0 && (
          <div className="empty">
            <h2>{view === "upcoming" ? "No upcoming matches" : "No past matches"}</h2>
            <p className="muted">{view === "upcoming" ? "Tickets you buy show up here, ready to scan at the gate." : "Matches you attended will appear here."}</p>
            {view === "upcoming" && <Link href="/" className="btn btn-primary">Browse fixtures</Link>}
          </div>)}
        <div className="bk-list">
          {shown.map(({ b, ts, when }) => {
            const ev = b.event; const count = b.items.reduce((n, i) => n + i.quantity, 0);
            const [label, cls] = STATUS[b.status] ?? [b.status, "gray"];
            const stands = Array.from(new Set(b.items.map((i) => i.enclosure).filter(Boolean))).join(", ");
            return (
              <article key={b.id} className="bk">
                <header className="bk-head">
                  <div className="bk-info">
                    <div className="bk-title"><Matchup home={ev?.home_team} away={ev?.away_team} category={ev?.category} title={ev?.name ?? ts[0]?.event ?? "Booking"} size={22} /></div>
                    <div className="bk-meta">
                      {ev?.name.includes(" · ") && <span>{ev.name.split(" · ").slice(1).join(" · ")}</span>}
                      {when && <span>{fmtDate(when)} · {fmtTime(when)}</span>}
                      {ev?.venue && <span>{ev.venue}</span>}
                    </div>
                  </div>
                  <dl className="bk-facts">
                    <div><dt>Status</dt><dd><span className={`tag ${cls}`}>{label}</span></dd></div>
                    <div><dt>Tickets</dt><dd>{count}{stands ? <small> · {stands}</small> : null}</dd></div>
                    <div><dt>Total</dt><dd className="num">{pkr(b.total_pkr)}</dd></div>
                    <div><dt>Booking</dt><dd className="mono">{b.id.slice(0, 8).toUpperCase()}</dd></div>
                  </dl>
                  <div className="bk-actions">
                    {b.status === "pending" && <Link className="btn btn-primary btn-sm" href={`/checkout/${b.id}`}>Complete payment</Link>}
                    {b.status === "confirmed" && <>
                      <button className={`btn btn-primary btn-sm${busy === `pdf${b.id}` ? " busy" : ""}`} disabled={busy === `pdf${b.id}`} onClick={() => pdf(b.id)}>
                        {busy !== `pdf${b.id}` && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>}
                        {busy === `pdf${b.id}` ? "Preparing…" : "Download PDF"}</button>
                      {refunded[b.id]
                        ? <span className="tag warn">Refund requested</span>
                        : <button className={`btn btn-ghost-dark btn-sm${busy === `ref${b.id}` ? " busy" : ""}`} disabled={busy === `ref${b.id}`} onClick={() => refund(b.id)}>Request refund</button>}
                    </>}
                  </div>
                </header>
                {ts.length > 0 && <div className="tickets">{ts.map((t, i) => <TicketStub key={t.id} t={t} index={i + 1} total={ts.length} />)}</div>}
              </article>);
          })}
        </div>
      </div>
    </main>
  );
}
