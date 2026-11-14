"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { fmtDate, saleState } from "@/lib/format";
import { pkr } from "@/lib/format";
import type { Availability, Booking, EventDetail, SiteInfo } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { useAuth } from "./AuthProvider";
import StadiumMap, { CAT_COLOR, CAT_LABEL } from "./StadiumMap";


export default function Purchase({ event, site }: { event: EventDetail; site: SiteInfo }) {
  const router = useRouter();
  const { me, ready } = useAuth();
  const [dayId, setDayId] = useState(event.days[0]?.id ?? "");
  const [avail, setAvail] = useState<Availability[]>([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [identity, setIdentity] = useState(false);
  const [name, setName] = useState(""); const [cnic, setCnic] = useState(""); const [agree, setAgree] = useState(false);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const idemKey = useRef<string>("");
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    if (!dayId) return;
    setLoading(true); setSel(null); setIdentity(false); setErr("");
    api<Availability[]>(`/event-days/${dayId}/availability`).then(setAvail).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [dayId]);
  useEffect(() => { if (me && !name) setName(me.full_name); }, [me, name]);

  const row = avail.find((a) => a.stand_code === sel) ?? null;
  const max = row ? Math.min(site.max_tickets_per_booking, row.available) : 1;
  const effQty = event.requires_cnic ? 1 : Math.min(qty, max || 1);
  const legend = useMemo(() => {
    const m = new Map<string, number>();
    avail.forEach((a) => { const cur = m.get(a.stand_category); if (cur === undefined || a.price_pkr < cur) m.set(a.stand_category, a.price_pkr); });
    return ["pavilion", "vvip", "vip", "premium", "first", "general"].filter((k) => m.has(k)).map((k) => ({ k, price: m.get(k)! }));
  }, [avail]);

  function pick(code: string) { setSel(code); setIdentity(false); setErr(""); setQty((q) => Math.max(1, q)); idemKey.current = ""; }

  async function proceed() {
    setErr("");
    if (!row) { setErr("Select a stand on the map first."); return; }
    if (ready && !me) { router.push(`/login?next=${encodeURIComponent(`/matches/${event.id}`)}`); return; }
    if (event.requires_cnic && !identity) { setIdentity(true); return; }
    if (event.requires_cnic && (!name.trim() || !cnic.trim())) { setErr("Enter your full name and CNIC."); return; }
    if (event.requires_cnic && !agree) { setErr("Please confirm the details are yours."); return; }
    setBusy(true);
    if (!idemKey.current) idemKey.current = crypto.randomUUID();
    try {
      const b = await api<Booking>("/bookings", {
        method: "POST", headers: { "Idempotency-Key": idemKey.current },
        json: { items: [{ inventory_id: row.inventory_id, quantity: effQty }], buyer_name: name, cnic: event.requires_cnic ? cnic : null },
      });
      router.push(`/checkout/${b.id}`);
    } catch (e) { setErr((e as Error).message); idemKey.current = ""; }
    finally { setBusy(false); }
  }

  const day = event.days.find((d) => d.id === dayId);
  const now = useNow([event.sale_opens_at, event.sale_closes_at], [event.sale_opens_at]);
  const sale = saleState(event.sale_opens_at, event.sale_closes_at, now);
  const notOpen = sale.state !== "open";
  return (
    <>
      <div className="container">
        {event.days.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Match day">
            {event.days.map((d, i) => <button key={d.id} role="tab" aria-selected={d.id === dayId} className={`tab${d.id === dayId ? " on" : ""}`} onClick={() => setDayId(d.id)}>Day {i + 1} · {fmtDate(d.starts_at)}</button>)}
          </div>
        )}
        {notOpen && <div className="alert" style={{ marginTop: 12 }}><b>{sale.label}.</b> {sale.state === "upcoming" ? "You can look at the stands now; booking starts when sales open." : "Booking is no longer available for this match."}</div>}
        {event.days.length === 1 && day && <p className="muted" style={{ margin: "14px 0 0" }}>{fmtDate(day.starts_at)}</p>}
        {event.requires_cnic && <div className="alert ok" style={{ marginTop: 12 }}>This match needs identity verification. One ticket per CNIC, in the buyer's own name.</div>}
        <div style={{ padding: "8px 0 4px", opacity: loading ? 0.5 : 1 }}>
          <button type="button" className="btn btn-outline btn-sm mapzoom" onClick={() => setZoom((z) => !z)} aria-pressed={zoom}>{zoom ? "Zoom out" : "Zoom in on map"}</button>
          <div className="mapwrap"><div style={{ width: zoom ? "190%" : "100%" }}><StadiumMap venue={event.venue} stands={avail} selected={sel} onSelect={pick} /></div></div>
          <div className="legend">
            {legend.map(({ k, price }) => <span key={k}><i style={{ background: CAT_COLOR[k] }} />{CAT_LABEL[k]} · from {pkr(price)}</span>)}
            <span><i style={{ background: "#6b6b6b", borderRadius: "50%" }} />Gate (for reference)</span>
            <span><i style={{ background: "#f4f4f2", border: "1px solid #9aa39d" }} />Entrance strip</span>
          </div>
        </div>
      </div>

      <div className="panel" aria-live="polite">
        <div className="container">
          <div className="panelgrid">
            <div>
              <div className="small" style={{ color: "var(--g700)" }}>{row ? CAT_LABEL[row.stand_category] : "Your selection"}</div>
              <div style={{ fontSize: 19, fontWeight: 600 }}>{row ? `${row.stand_name} Stand` : "Select a stand"}</div>
              <div className="small muted">{row ? (row.available <= 20 ? `Selling fast · ${row.available} left` : `${row.available} left`) : "Click a coloured stand on the map"}</div>
              {row?.gate_number && <div className="small" style={{ color: "var(--g900)", marginTop: 2 }}>Enter via Gate {row.gate_number}</div>}
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 600, color: "var(--g900)", marginBottom: 6 }}>{row ? `${pkr(row.price_pkr)} each` : "PKR 0"}</div>
              {event.requires_cnic ? <span className="small muted">1 ticket per CNIC</span> : (
                <div className="qty">
                  <button aria-label="Fewer tickets" onClick={() => setQty(Math.max(1, effQty - 1))}>−</button>
                  <b style={{ minWidth: 18, textAlign: "center" }}>{effQty}</b>
                  <button aria-label="More tickets" onClick={() => setQty(Math.min(max, effQty + 1))}>+</button>
                  <span className="small muted">max {site.max_tickets_per_booking}</span>
                </div>)}
            </div>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, marginBottom: 8 }}><span>Total</span><span>{row ? pkr(row.price_pkr * effQty) : "PKR 0"}</span></div>
              {!identity && <button className="btn btn-primary" style={{ width: "100%" }} onClick={proceed} disabled={busy || notOpen}>{event.requires_cnic ? "Continue" : busy ? "Reserving…" : "Continue to payment"}</button>}
              <div className="small muted" style={{ marginTop: 6 }}>Seats are held for {site.reservation_minutes} minutes while you pay.</div>
            </div>
          </div>
          {err && <div className="alert err" role="alert" style={{ marginTop: 12 }}>{err}</div>}
          {identity && row && (
            <div className="card" style={{ marginTop: 14, maxWidth: 520 }}>
              <h3 style={{ fontSize: 17, marginBottom: 4 }}>Verify your identity</h3>
              <p className="small muted" style={{ margin: "0 0 12px" }}>Use your own name and CNIC. You'll show this CNIC at the gate.</p>
              <label className="field"><span>Full name (as on CNIC)</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
              <label className="field"><span>CNIC number</span><input className="input" inputMode="numeric" placeholder="35202-1234567-1" value={cnic} onChange={(e) => setCnic(e.target.value)} /></label>
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, marginBottom: 14 }}>
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
                <span>I confirm these details are mine and I'll show this CNIC at the gate. It is stored securely and used only for entry.</span>
              </label>
              <button className="btn btn-primary" style={{ width: "100%" }} onClick={proceed} disabled={busy}>{busy ? "Reserving…" : "Continue to payment"}</button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
