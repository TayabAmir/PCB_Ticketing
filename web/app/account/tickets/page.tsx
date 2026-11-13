"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, apiBlob } from "@/lib/api";
import { pkr } from "@/lib/format";
import type { Booking, Ticket } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import TicketStub from "@/components/TicketStub";

export default function MyTickets() {
  const { me, ready } = useAuth();
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try { const [b, t] = await Promise.all([api<Booking[]>("/bookings"), api<Ticket[]>("/tickets")]); setBookings(b); setTickets(t); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { if (ready && !me) router.push("/login?next=/account/tickets"); else if (me) void load(); }, [ready, me, router, load]);

  async function pdf(id: string) {
    try { const blob = await apiBlob(`/bookings/${id}/tickets.pdf`); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "pcb-tickets.pdf"; a.click(); URL.revokeObjectURL(a.href); }
    catch (e) { setErr((e as Error).message); }
  }
  async function refund(id: string) {
    setErr(""); setMsg("");
    try { await api(`/bookings/${id}/refund-request?reason=${encodeURIComponent("Requested by customer")}`, { method: "POST" }); setMsg("Refund requested. We'll review it and email you."); }
    catch (e) { setErr((e as Error).message); }
  }

  return (
    <main>
      <div className="pagehead"><div className="container"><h1>My tickets</h1></div></div>
      <div className="container section">
        {err && <div className="alert err" role="alert">{err}</div>}
        {msg && <div className="alert ok">{msg}</div>}
        {bookings && bookings.length === 0 && <p className="muted">You haven't booked anything yet. <Link href="/">Browse fixtures</Link></p>}
        {bookings?.map((b) => {
          const ts = tickets.filter((t) => t.booking_id === b.id);
          return (
            <section key={b.id} style={{ marginBottom: 30 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div><b>{ts[0]?.event ?? "Booking"}</b> <span className={`tag ${b.status === "confirmed" ? "" : b.status === "pending" ? "warn" : "gray"}`}>{b.status}</span>
                  <div className="small muted">{pkr(b.total_pkr)} · {b.items.reduce((n, i) => n + i.quantity, 0)} ticket(s)</div></div>
                <div style={{ display: "flex", gap: 8 }}>
                  {b.status === "pending" && <Link className="btn btn-primary btn-sm" href={`/checkout/${b.id}`}>Complete payment</Link>}
                  {b.status === "confirmed" && <>
                    <button className="btn btn-primary btn-sm" onClick={() => pdf(b.id)}>Download PDF</button>
                    <button className="btn btn-outline btn-sm" onClick={() => refund(b.id)}>Request refund</button></>}
                </div>
              </div>
              {ts.length > 0 && <div className="tickets">{ts.map((t, i) => <TicketStub key={t.id} t={t} index={i + 1} total={ts.length} />)}</div>}
            </section>);
        })}
      </div>
    </main>
  );
}
