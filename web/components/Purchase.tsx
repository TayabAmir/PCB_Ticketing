"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/lib/nav";
import { api } from "@/lib/api";
import { fmtDate, saleState } from "@/lib/format";
import { pkr } from "@/lib/format";
import type { Availability, Booking, EventDetail, SeatMap, SiteInfo, VenueMap } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { useAuth } from "./AuthProvider";
import StadiumMap, { BlockInfo } from "./StadiumMap";
import SeatPicker from "./SeatPicker";

const seatName = (id: string) => { const [b, r, n] = id.split("-"); return { block: b, row: r, n, short: `${b} · ${r}${n}` }; };

export default function Purchase({ event, site, map }: { event: EventDetail; site: SiteInfo; map: VenueMap | null }) {
  const router = useRouter();
  const { me, ready } = useAuth();
  const [dayId, setDayId] = useState(event.days[0]?.id ?? "");
  const [avail, setAvail] = useState<Availability[]>([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<string | null>(null);          // stand the order is for
  const [view, setView] = useState<"map" | "stand" | "block">("map");
  const [block, setBlock] = useState<string | null>(null);
  const [seatMap, setSeatMap] = useState<SeatMap | null>(null);
  const [seats, setSeats] = useState<string[]>([]);
  const [identity, setIdentity] = useState(false);
  const [name, setName] = useState(""); const [cnic, setCnic] = useState(""); const [agree, setAgree] = useState(false);
  const [err, setErr] = useState(""); const [tip, setTip] = useState(""); const [busy, setBusy] = useState<false | string>(false);
  const idemKey = useRef<string>("");

  const activeInventory = useRef<string | null>(null);
  useEffect(() => {
    if (!dayId) return;
    let active = true;
    activeInventory.current = null; idemKey.current = ""; setAvail([]);
    setLoading(true); setSel(null); setView("map"); setBlock(null); setSeats([]); setSeatMap(null); setIdentity(false); setErr("");
    api<Availability[]>(`/event-days/${dayId}/availability`).then(rows => { if (active) setAvail(rows); })
      .catch(e => { if (active) setErr(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dayId]);
  useEffect(() => { if (me && !name) setName(me.full_name); }, [me, name]);

  const loadSeats = useCallback(async (inventoryId: string, quiet = false) => {
    const m = await api<SeatMap>(`/event-days/${dayId}/inventory/${inventoryId}/seats`, { quiet });
    if (activeInventory.current === m.inventory_id) setSeatMap(m);
    return m;
  }, [dayId]);
  // Keep taken seats fresh while someone is choosing.
  useEffect(() => {
    if (!sel || view === "map") return;
    const t = setInterval(() => { if (!document.hidden) loadSeats(sel, true).catch(() => {}); }, 20000);
    return () => clearInterval(t);
  }, [sel, view, loadSeats]);

  const row = avail.find((a) => a.inventory_id === sel) ?? null;
  const max = event.requires_cnic ? 1 : Math.min(site.max_tickets_per_booking, row?.available ?? 0);
  const legend = useMemo(() => {
    const m = new Map<string, number>();
    avail.forEach((a) => { const cur = m.get(a.stand_category); if (cur === undefined || a.price_pkr < cur) m.set(a.stand_category, a.price_pkr); });
    return Array.from(m, ([k, price]) => ({ k, price }));
  }, [avail]);
  const blocks: BlockInfo[] = useMemo(() => (seatMap && seatMap.inventory_id === sel ? seatMap.blocks.map((b) => {
    const total = b.rows.reduce((n, r) => n + r.seats, 0);
    return { code: b.code, tier: b.tier, col: b.col, total, free: total - b.taken.length, picked: seats.filter((s) => s.startsWith(`${b.code}-`)).length };
  }) : []), [seatMap, sel, seats]);
  const curBlock = seatMap?.blocks.find((b) => b.code === block) ?? null;

  async function pick(inventoryId: string) {
    setErr(""); setTip(""); setIdentity(false);
    activeInventory.current = inventoryId;
    if (inventoryId !== sel) { setSeats([]); idemKey.current = ""; setSeatMap(null); }
    setSel(inventoryId); setBlock(null); setView("stand");
    try { await loadSeats(inventoryId); } catch (e) { setErr((e as Error).message); }
  }
  // Block -> seats: the seat view grows out of the block that was clicked while the map zooms past it and fades
  // (FLIP with Web Animations, transform + opacity only, so it stays on the GPU). Back plays it in reverse.
  const stageRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const seatRef = useRef<HTMLDivElement>(null);
  const origin = useRef<DOMRect | null>(null);
  const flipping = useRef(false);
  const reduce = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function blockRect(code: string) {
    return mapRef.current?.querySelector(`[data-block="${code}"]`)?.getBoundingClientRect() ?? null;
  }
  function flip(open: boolean) {
    const seat = seatRef.current, map = mapRef.current, from = origin.current;
    if (!seat || !map || !from || reduce()) return null;
    const to = seat.getBoundingClientRect(), stage = stageRef.current!.getBoundingClientRect();
    const sc = Math.min(from.width / to.width, from.height / to.height);
    const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const small = { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 0 }, full = { transform: "none", opacity: 1 };
    const ox = from.left + from.width / 2 - stage.left, oy = from.top + from.height / 2 - stage.top;
    map.style.transformOrigin = `${ox}px ${oy}px`;
    const mapIn = { transform: "none", opacity: 1 }, mapOut = { transform: "scale(2.2)", opacity: 0 };
    const opts = { duration: open ? 520 : 420, easing: open ? "cubic-bezier(.16,1,.3,1)" : "cubic-bezier(.4,0,.2,1)", fill: "both" as FillMode };
    map.getAnimations().forEach((a) => a.cancel()); seat.getAnimations().forEach((a) => a.cancel());
    map.animate(open ? [mapIn, mapOut] : [mapOut, mapIn], { ...opts, duration: open ? 420 : 460 });
    return seat.animate(open ? [small, full] : [full, small], opts);
  }
  useLayoutEffect(() => {
    if (view === "block" && block) flip(true);
    else { mapRef.current?.getAnimations().forEach((a) => a.cancel()); if (stageRef.current) stageRef.current.style.minHeight = ""; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, block]);

  function openBlock(code: string) { origin.current = blockRect(code); setBlock(code); setView("block"); setTip(""); }
  async function back(to: "map" | "stand") {
    setTip("");
    if (flipping.current) return;
    if (view === "block") {  // shrink the seats back into their block first
      const stage = stageRef.current, map = mapRef.current;
      if (stage && map) stage.style.minHeight = `${map.offsetHeight}px`;  // room for the map while it zooms back in
      const a = flip(false);
      if (a) { flipping.current = true; try { await a.finished; } catch { /* cancelled */ } flipping.current = false; }
    }
    if (to === "stand") { setView("stand"); setBlock(null); }
    else { setView("map"); setBlock(null); }
  }
  function toggle(id: string) {
    setErr(""); idemKey.current = "";
    if (seats.includes(id)) { setSeats(seats.filter((s) => s !== id)); setTip(""); return; }
    if (max === 1) { setSeats([id]); return; }
    if (seats.length >= max) { setTip(`You can pick up to ${max} seats in one booking.`); return; }
    setSeats([...seats, id].sort()); setTip("");
  }

  async function proceed() {
    setErr("");
    if (!row || seats.length === 0) { setErr("Pick your seats first."); return; }
    if (ready && !me) { setBusy("Taking you to sign in…"); router.push(`/login?next=${encodeURIComponent(`/matches/${event.id}`)}`); return; }
    if (event.requires_cnic && !identity) { setIdentity(true); return; }
    if (event.requires_cnic && (!name.trim() || !cnic.trim())) { setErr("Enter your full name and CNIC."); return; }
    if (event.requires_cnic && !agree) { setErr("Please confirm the details are yours."); return; }
    setBusy("Reserving…");
    if (!idemKey.current) idemKey.current = crypto.randomUUID();
    try {
      const b = await api<Booking>("/bookings", {
        method: "POST", headers: { "Idempotency-Key": idemKey.current },
        json: { items: [{ inventory_id: row.inventory_id, quantity: seats.length, seats }], buyer_name: name, cnic: event.requires_cnic ? cnic : null },
      });
      router.push(`/checkout/${b.id}`);
    } catch (e) {
      const msg = (e as Error).message; setErr(msg); idemKey.current = "";
      if (/taken/i.test(msg) && sel) {  // someone else got there first: refresh and drop seats that are gone
        try {
          const m = await loadSeats(sel);
          const gone = new Set(m.blocks.flatMap((b) => b.taken.map((t) => `${b.code}-${t}`)));
          setSeats((cur) => cur.filter((s) => !gone.has(s))); setIdentity(false);
        } catch { /* keep the message */ }
      }
      setBusy(false);  // on success the spinner keeps going until the checkout page shows
    }
  }

  const day = event.days.find((d) => d.id === dayId);
  const now = useNow([event.sale_opens_at, event.sale_closes_at], [event.sale_opens_at]);
  const sale = saleState(event.sale_opens_at, event.sale_closes_at, now);
  const notOpen = sale.state !== "open";
  const total = row ? row.price_pkr * seats.length : 0;
  const focus = view === "map" ? null : sel;
  const standRow = row;
  const mapped = map && map.segments.length > 0 && new Set(avail.map(a => a.stand_code)).size === avail.length
    && avail.every(a => map.segments.some(s => s.kind === "stand" && s.code === a.stand_code));
  const color = (cat: string) => map?.categories[cat]?.color ?? "#28724a";
  const categoryLabel = (cat: string) => map?.categories[cat]?.label ?? avail.find(a => a.stand_category === cat)?.category ?? cat;
  const standList = avail.map(a => <button type="button" className="btn btn-outline btn-sm" key={a.inventory_id}
    disabled={a.available === 0} onClick={() => pick(a.inventory_id)}>{a.stand_name} · {a.available} left</button>);

  return (
    <div className="container buy">
      {event.days.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Match day">
          {event.days.map((d, i) => <button key={d.id} role="tab" aria-selected={d.id === dayId} className={`tab${d.id === dayId ? " on" : ""}`} onClick={() => setDayId(d.id)}>Day {i + 1} · {fmtDate(d.starts_at)}</button>)}
        </div>
      )}
      {notOpen && <div className="alert warn" role="status"><b>{sale.label}.</b> {sale.state === "upcoming" ? "You can look at the stands now; booking starts when sales open." : "Booking is no longer available for this match."}</div>}

      <div className="buy-grid">
        <section className={`buy-map card${loading ? " stale" : ""}`} aria-label="Stadium map" aria-busy={loading || undefined}>
          <div className="buy-map-head">
            {view === "map" ? (
              <div><h2>Choose your stand</h2><p className="small muted">{event.days.length === 1 && day ? `${fmtDate(day.starts_at)} · ` : ""}Select a stand to see its blocks and seats.</p></div>
            ) : (
              <div>
                <nav className="crumbs" aria-label="Map level">
                  <button type="button" onClick={() => back("map")}>All stands</button><span>›</span>
                  {view === "block" ? <><button type="button" onClick={() => back("stand")}>{standRow?.stand_name}</button><span>›</span><b>Block {block}</b></> : <b>{standRow?.stand_name}</b>}
                </nav>
                <h2>{view === "stand" ? "Choose a block" : "Pick your seats"}</h2>
                <p className="small muted">{view === "stand" ? "Each block shows how many seats are left." : "Click a seat to select it, click again to remove it. Drag or scroll to move around the block."}</p>
              </div>)}
            {view !== "map" && <button type="button" className="btn btn-outline btn-sm" onClick={() => back(view === "block" ? "stand" : "map")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>Back</button>}
          </div>

          <div ref={stageRef} className={`map-stage${view === "block" ? " block-view" : ""}`}>
            <div ref={mapRef} className="smap-wrap" aria-hidden={view === "block" || undefined}>
              {mapped ? <StadiumMap venue={event.venue} city={event.city} map={map} stands={avail}
                selected={row?.stand_code ?? null} onSelect={code => { const stand = avail.find(a => a.stand_code === code); if (stand) pick(stand.inventory_id); }}
                focus={focus ? row?.stand_code : null} blocks={blocks} onBlock={openBlock} spin={view === "stand"} />
                : view === "map" ? <div className="venue-choices">{standList}</div>
                : <div className="venue-choices">{blocks.map(b => <button type="button" className="btn btn-outline btn-sm" key={b.code}
                    disabled={b.free <= 0} onClick={() => openBlock(b.code)}>Block {b.code} · {b.free} left</button>)}</div>}
            </div>
            {view === "block" && curBlock && row && (
              <div ref={seatRef} className="seat-layer"><SeatPicker block={curBlock} selected={seats} onToggle={toggle} color={color(row.stand_category)} /></div>)}
          </div>

          {mapped && view === "map" && <details><summary>Choose a stand from a list</summary><div className="venue-choices">{standList}</div></details>}
          {view !== "block" && <div className="legend">
            {legend.map(({ k, price }) => <span key={k}><i style={{ background: color(k) }} />{categoryLabel(k)} · from {pkr(price)}</span>)}
            {mapped && view === "map" && <>
              <span><i style={{ background: "#6b6b6b", borderRadius: "50%" }} />Gate</span>
              {map.segments.some(s => s.kind === "strip") && <span><i style={{ background: "#f4f4f2", border: "1px solid #9aa39d" }} />Entrance strip</span>}</>}
          </div>}
        </section>

        <aside className={`buy-panel card${seats.length ? "" : " empty"}${identity ? " id" : ""}`} aria-live="polite" aria-label="Your order">
          {row ? <>
            <div className="bp-cat"><i style={{ background: color(row.stand_category) }} />{categoryLabel(row.stand_category)}</div>
            <h2 className="bp-title">{row.stand_name} Stand</h2>
            <div className="bp-facts">
              {row.gate_number && <span>Gate {row.gate_number}</span>}
              <span className={row.available <= 20 ? "hot" : ""}>{row.available <= 20 ? `Selling fast · ${row.available} left` : `${row.available.toLocaleString("en-PK")} seats left`}</span>
            </div>
            {seats.length > 0
              ? <div className="bp-seats" aria-label="Your seats">{seats.map((s) => { const n = seatName(s); return (
                  <span key={s} className="bp-seat" title={`Block ${n.block}, row ${n.row}, seat ${n.n}`}>{n.short}
                    <button type="button" aria-label={`Remove block ${n.block} row ${n.row} seat ${n.n}`} onClick={() => toggle(s)}>×</button></span>); })}</div>
              : <p className="bp-tip">{view === "block" ? "Click seats on the map to add them." : "Choose a block, then click the seats you want."}</p>}
            {tip && <p className="bp-tip" role="status">{tip}</p>}
          </> : <>
            <div className="bp-cat">Your order</div>
            <h2 className="bp-title">Select a stand</h2>
            <p className="small muted" style={{ margin: "4px 0 0" }}>Pick a stand on the map, then choose your seats.</p>
          </>}

          <div className="bp-rows">
            <div className="bp-row"><span>Price per ticket</span><b className="num">{row ? pkr(row.price_pkr) : "—"}</b></div>
            <div className="bp-row"><span>Tickets</span><b className="num">{seats.length}{event.requires_cnic ? <small className="muted"> · 1 per CNIC</small> : <small className="muted"> · max {site.max_tickets_per_booking}</small>}</b></div>
            <div className="bp-row total"><span>Total</span><b className="num">{pkr(total)}</b></div>
          </div>

          {event.requires_cnic && !identity && <div className="bp-note">This match needs your CNIC. One ticket per CNIC, in the buyer's own name.</div>}
          {err && <div className="alert err" role="alert">{err}</div>}

          {identity && row ? (
            <div className="bp-id">
              <h3>Verify your identity</h3>
              <p className="small muted">Use your own name and CNIC. You'll show this CNIC at the gate.</p>
              <label className="field"><span>Full name (as on CNIC)</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
              <label className="field"><span>CNIC number</span><input className="input" inputMode="numeric" placeholder="35202-1234567-1" value={cnic} onChange={(e) => setCnic(e.target.value)} /></label>
              <label className="bp-check">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>These details are mine and I'll show this CNIC at the gate. It's stored securely and used only for entry.</span>
              </label>
              <button className={`btn btn-primary bp-cta${busy ? " busy" : ""}`} onClick={proceed} disabled={!!busy}>{busy || "Continue to payment"}</button>
              <button type="button" className="btn btn-ghost-dark btn-sm bp-back" onClick={() => setIdentity(false)}>Back</button>
            </div>
          ) : (
            <button className={`btn btn-primary bp-cta${busy ? " busy" : ""}`} onClick={proceed} disabled={!!busy || notOpen || seats.length === 0}>
              {busy || (seats.length === 0 ? "Pick your seats" : event.requires_cnic ? "Continue" : `Continue with ${seats.length} seat${seats.length > 1 ? "s" : ""}`)}</button>
          )}
          <p className="bp-hold">Seats are held for {site.reservation_minutes} minutes while you pay. Pay by card, JazzCash, Easypaisa or Raast.</p>
        </aside>
      </div>
    </div>
  );
}
