"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { pkr } from "@/lib/format";
import { fmtTime } from "@/lib/format";
import type { Booking, PayMethod } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";
import { Busy, Sk, SkLines } from "@/components/Skeleton";

export default function Checkout({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, ready } = useAuth();
  const router = useRouter();
  const [b, setB] = useState<Booking | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const [methods, setMethods] = useState<PayMethod[]>([]); const [method, setMethod] = useState("");
  const [mobile, setMobile] = useState(""); const [card, setCard] = useState({ no: "", exp: "", cvv: "" });
  useEffect(() => { api<PayMethod[]>("/payment-methods").then((m) => { setMethods(m); setMethod((c) => c || m[0]?.code || ""); }).catch(() => {}); }, []);

  useEffect(() => {
    if (ready && !me) { router.push(`/login?next=${encodeURIComponent(`/checkout/${id}`)}`); return; }
    if (me) api<Booking>(`/bookings/${id}`).then(setB).catch((e) => setErr(e.message));
  }, [ready, me, id, router]);
  useEffect(() => {
    if (!b || b.status !== "pending") return;
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(b.expires_at).getTime() - Date.now()) / 1000)));
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t);
  }, [b]);

  // These details are only checked for shape. Card and wallet details are entered on the provider's own page in production, never stored here.
  function problem(): string {
    const m = methods.find((x) => x.code === method);
    if (!m) return "Choose a payment method";
    if (m.field === "mobile" && !/^03\d{9}$/.test(mobile.replace(/[\s-]/g, ""))) return `Enter your ${m.label} mobile number, like 0300 1234567`;
    if (m.field === "card") {
      if (card.no.replace(/\s/g, "").length < 15) return "Enter your card number";
      if (!/^\d{2}\s*\/\s*\d{2}$/.test(card.exp)) return "Enter the expiry as MM / YY";
      if (!/^\d{3,4}$/.test(card.cvv)) return "Enter the 3 digit security code";
    }
    return "";
  }
  async function pay() {
    const p = problem(); if (p) { setErr(p); return; }
    setBusy(true); setErr("");
    try { const r = await api<{ checkout_url: string }>(`/bookings/${id}/pay`, { method: "POST", json: { method } }); window.location.href = r.checkout_url; }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  async function cancel() {
    try { await api(`/bookings/${id}/cancel`, { method: "POST" }); router.push("/"); } catch (e) { setErr((e as Error).message); }
  }

  const expired = b?.status === "pending" && left === 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const tickets = b?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const ev = b?.event;
  const title = ev ? matchTitleFromEvent(ev) : "Your booking";
  const open = b?.status === "pending" && !expired;
  return (
    <main className="container" style={{ maxWidth: 940, padding: "32px 20px" }}>
      <h1 style={{ fontSize: 26, marginBottom: 16 }}>Checkout</h1>
      {err && !b && <div className="alert err" role="alert">{err}</div>}
      {!b && !err && <div className="pay-grid" aria-busy="true"><Busy label="Loading your booking" />
        <div className="card" aria-hidden="true"><Sk w="70%" h={18} /><Sk w="50%" h={12} style={{ margin: "10px 0 18px" }} /><SkLines n={2} /><Sk h={1} style={{ margin: "16px 0" }} /><Sk w="40%" h={16} /></div>
        <div className="card" aria-hidden="true"><Sk w={90} h={16} style={{ marginBottom: 14 }} />{[0, 1, 2, 3].map((i) => <Sk key={i} h={58} r={10} style={{ marginBottom: 10 }} />)}<Sk h={44} r={8} style={{ marginTop: 6 }} /></div>
      </div>}
      {b && (
        <div className="pay-grid fade-in">
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{title}</b><span className={`tag ${b.status === "confirmed" ? "" : b.status === "pending" ? "warn" : "gray"}`}>{b.status}</span></div>
            {ev && <div className="small muted" style={{ margin: "4px 0 12px" }}>{new Date(ev.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {fmtTime(ev.starts_at)} · {ev.venue}</div>}
            {b.items.map((i) => <div key={i.inventory_id} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>{i.quantity} × {i.enclosure ?? "Ticket"}</span><span>{pkr(i.quantity * i.unit_price_pkr)}</span></div>)}
            {b.seats && b.seats.length > 0 && <div className="bp-seats" aria-label="Your seats">{b.seats.map((x) => { const [bl, r, n] = x.split("-"); return <span key={x} className="bp-seat" style={{ paddingRight: 10 }} title={`Block ${bl}, row ${r}, seat ${n}`}>{bl} · {r}{n}</span>; })}</div>}
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, borderTop: "1px solid var(--line)", marginTop: 10, paddingTop: 10 }}><span>Total ({tickets} ticket{tickets === 1 ? "" : "s"})</span><span>{pkr(b.total_pkr)}</span></div>
            {open && <div className="alert ok" style={{ marginTop: 14, marginBottom: 0 }}>Seats held for <b>{mm}:{ss}</b></div>}
          </div>
          <div className="card">
            {open && <>
              <b>Pay with</b>
              <div role="radiogroup" aria-label="Payment method" style={{ marginTop: 10 }}>
                {methods.map((m) => (
                  <div key={m.code}>
                    <label className={`pm-row${method === m.code ? " on" : ""}`}>
                      <input type="radio" name="method" checked={method === m.code} onChange={() => { setMethod(m.code); setErr(""); }} />
                      <span style={{ flex: 1 }}><b>{m.label}</b><span className="small muted" style={{ display: "block" }}>{m.hint}</span></span>
                      <span className={`pm-logo pm-${m.code}`}>{LOGO[m.code]}</span>
                    </label>
                    {method === m.code && m.field === "mobile" && <div className="pm-body"><label className="small muted" htmlFor="mob">{m.label} mobile number</label><input id="mob" className="input" inputMode="numeric" placeholder="0300 1234567" value={mobile} onChange={(e) => setMobile(e.target.value)} /></div>}
                    {method === m.code && m.field === "card" && <div className="pm-body">
                      <label className="small muted" htmlFor="cn">Card number</label><input id="cn" className="input" inputMode="numeric" placeholder="4242 4242 4242 4242" value={card.no} onChange={(e) => setCard({ ...card, no: e.target.value })} />
                      <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                        <div style={{ flex: 1 }}><label className="small muted" htmlFor="ce">Expiry</label><input id="ce" className="input" placeholder="MM / YY" value={card.exp} onChange={(e) => setCard({ ...card, exp: e.target.value })} /></div>
                        <div style={{ flex: 1 }}><label className="small muted" htmlFor="cv">Security code</label><input id="cv" className="input" inputMode="numeric" placeholder="123" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} /></div>
                      </div></div>}
                    {method === m.code && m.field === "qr" && <div className="pm-body small muted">You'll approve this payment from your bank or wallet app on the next page.</div>}
                  </div>
                ))}
              </div>
              {err && <div className="alert err" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>{err}</div>}
              <button className={`btn btn-primary${busy ? " busy" : ""}`} style={{ width: "100%", marginTop: 12 }} onClick={pay} disabled={busy}>{busy ? "Redirecting…" : `Pay ${pkr(b.total_pkr)}`}</button>
              <button className="btn btn-outline" style={{ width: "100%", marginTop: 8 }} onClick={cancel}>Cancel booking</button>
            </>}
            {(expired || b.status === "expired") && <div className="alert err" style={{ marginBottom: 0 }}>This reservation expired and the seats were released. <Link href="/">Start again</Link></div>}
            {b.status === "confirmed" && <div className="alert ok" style={{ marginBottom: 0 }}>Payment received. Your tickets are ready. <Link href="/account/tickets">View my tickets</Link></div>}
            {b.status === "cancelled" && <div className="alert err" style={{ marginBottom: 0 }}>This booking was cancelled.</div>}
          </div>
        </div>
      )}
    </main>
  );
}

const LOGO: Record<string, string> = { card: "VISA", jazzcash: "JC", easypaisa: "EP", raast: "QR" };
function matchTitleFromEvent(e: NonNullable<Booking["event"]>) { return e.name; }
