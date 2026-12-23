"use client";
import { useEffect, useState } from "react";
import { useRouter } from "@/lib/nav";
import { api } from "@/lib/api";
import { ErrorNote } from "@/components/admin";
import { Busy, Sk } from "@/components/Skeleton";
import Select from "@/components/Select";
import { Flag } from "@/components/Flag";
import { FORMATS, TEAMS, matchTitle, ordinal } from "@/lib/teams";

interface Venue { categories?: Record<string, { label: string }>; id: string; name: string; enclosures: { id: string; name: string; code: string; category: string; capacity: number }[] }
const CAT_NAME: Record<string, string> = { vvip: "VVIP", vip: "VIP", premium: "Premium", first: "First Class", general: "General", pavilion: "Main Pavilion" };
interface StandRow { on: boolean; price: string; cap: string }

interface Detail { id: string; name: string; category: string; home_team: string | null; away_team: string | null; match_format: string | null; match_number: number | null; series: string | null; venue_id: string; published: boolean; requires_cnic: boolean; sale_opens_at: string | null; sale_closes_at: string | null;
  days: { id: string; starts_at: string; has_sales: boolean }[];
  inventory: { id: string; event_day_id: string; enclosure_id: string; price_pkr: number; capacity: number; sold: number; reserved: number }[] }
// All match and sale times are entered and shown in Pakistan time (UTC+5, no DST), whatever the admin's computer clock says.
const local = (iso: string | null) => (iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Karachi" }).replace(" ", "T").slice(0, 16) : "");

export default function MatchForm({ eventId }: { eventId?: string }) {
  const editing = !!eventId;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [dayIds, setDayIds] = useState<(string | null)[]>([null]);
  const router = useRouter();
  const [venues, setVenues] = useState<Venue[]>([]); const [venueId, setVenueId] = useState("");
  const [name, setName] = useState(""); const [cnic, setCnic] = useState(false); const [publish, setPublish] = useState(false);
  const [category, setCategory] = useState("men");
  const [home, setHome] = useState("pk"); const [away, setAway] = useState(""); const [format, setFormat] = useState("test");
  const [number, setNumber] = useState<number | null>(null); const [series, setSeries] = useState(""); const [titleEdited, setTitleEdited] = useState(false);
  const [days, setDays] = useState<string[]>([""]); const [opens, setOpens] = useState(""); const [closes, setCloses] = useState("");
  const [rows, setRows] = useState<Record<string, StandRow>>({});
  const [held, setHeld] = useState<Record<string, number>>({});
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(""); 

  useEffect(() => {
    (async () => {
      const v = await api<Venue[]>("/admin/venues"); setVenues(v);
      if (!eventId) { setVenueId(v[0]?.id ?? ""); return; }
      const d = await api<Detail>(`/admin/events/${eventId}`);
      setDetail(d); setVenueId(d.venue_id); setName(d.name); setTitleEdited(true);
      setCategory(d.category ?? "men"); setHome(d.home_team ?? ""); setAway(d.away_team ?? ""); setFormat(d.match_format ?? "test"); setNumber(d.match_number); setSeries(d.series ?? ""); setCnic(d.requires_cnic); setPublish(d.published);
      setOpens(local(d.sale_opens_at)); setCloses(local(d.sale_closes_at));
      setDays(d.days.map((x) => local(x.starts_at))); setDayIds(d.days.map((x) => x.id));
    })().catch((e) => setErr(e.message));
  }, [eventId]);
  useEffect(() => { if (!titleEdited) setName(matchTitle(home, away, format, number, category)); }, [home, away, format, number, category, titleEdited]);
  const venue = venues.find((v) => v.id === venueId);
  useEffect(() => {
    if (!venue) return;
    const inv = detail?.inventory ?? [];
    setRows(Object.fromEntries(venue.enclosures.map((e) => {
      const mine = inv.filter((r) => r.enclosure_id === e.id);
      if (editing) return [e.id, mine.length ? { on: true, price: String(mine[0].price_pkr), cap: String(mine[0].capacity) } : { on: false, price: "", cap: String(e.capacity) }];
      return [e.id, { on: true, price: "", cap: String(e.capacity) }];
    })));
    setHeld(Object.fromEntries(venue.enclosures.map((e) => [e.id, Math.max(0, ...inv.filter((r) => r.enclosure_id === e.id).map((r) => r.sold + r.reserved))])));
  }, [venue, detail, editing]);
  const iso = (v: string) => new Date(`${v}:00+05:00`).toISOString();
  const categoryName = (code: string) => venue?.categories?.[code]?.label ?? CAT_NAME[code] ?? code;
  const cats = Array.from(new Set(venue?.enclosures.map((x) => x.category) ?? []));
  const setCatPrice = (cat: string, price: string) => setRows((r) => Object.fromEntries(Object.entries(r).map(([id, row]) => [id, venue?.enclosures.find((x) => x.id === id)?.category === cat ? { ...row, price } : row])));
  const setRow = (id: string, p: Partial<StandRow>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (!venue) return;
    const active = venue.enclosures.filter((x) => rows[x.id]?.on);
    if (!home || !away) return setErr("Choose both teams.");
    if (home === away) return setErr("The two teams must be different.");
    if (!name.trim()) return setErr("Enter a match title.");
    if (days.some((d) => !d)) return setErr("Set a date and time for every match day.");
    if (active.length === 0) return setErr("Select at least one stand.");
    for (const x of active) {
      const r = rows[x.id]; const price = Number(r.price), cap = Number(r.cap);
      if (!r.price || price < 0 || Number.isNaN(price)) return setErr(`Enter a price for ${x.name}.`);
      if (!cap || cap < 1 || cap > x.capacity) return setErr(`Capacity for ${x.name} must be between 1 and ${x.capacity}.`);
      if (cap < (held[x.id] ?? 0)) return setErr(`${x.name} already has ${held[x.id]} tickets sold or held, so capacity can't be lower.`);
    }
    if (editing && detail) {
      if (opens && closes && new Date(closes) <= new Date(opens)) return setErr("Sales must close after they open.");
      try {
        setBusy("Saving match…");
        await api(`/admin/events/${detail.id}`, { method: "PATCH", json: {
          name: name.trim(), requires_cnic: cnic, category, home_team: home, away_team: away, match_format: format, match_number: number, series: series.trim() || null, sale_opens_at: opens ? iso(opens) : null, sale_closes_at: closes ? iso(closes) : null,
          days: days.map((d, i) => ({ id: dayIds[i], starts_at: iso(d) })) } });
        const d2 = await api<Detail>(`/admin/events/${detail.id}`);
        for (const x of venue.enclosures) {
          const r = rows[x.id];
          for (const day of d2.days) {
            const cur = d2.inventory.find((i) => i.event_day_id === day.id && i.enclosure_id === x.id);
            setBusy(`Saving stands… ${x.name}`);
            if (r.on && !cur) await api("/admin/inventory", { method: "POST", json: { event_day_id: day.id, enclosure_id: x.id, category_name: categoryName(x.category), price_pkr: Number(r.price), capacity: Number(r.cap) } });
            else if (r.on && cur && (cur.price_pkr !== Number(r.price) || cur.capacity !== Number(r.cap))) await api(`/admin/inventory/${cur.id}`, { method: "PATCH", json: { price_pkr: Number(r.price), capacity: Number(r.cap) } });
            else if (!r.on && cur) await api(`/admin/inventory/${cur.id}`, { method: "DELETE" });
          }
        }
        if (publish !== detail.published) await api(`/admin/events/${detail.id}/publish?published=${publish}`, { method: "POST" });
        router.push("/admin/matches");
      } catch (x) { setErr((x as Error).message + " Some changes may have been saved; reload to check."); setBusy(""); }
      return;
    }
    try {
      setBusy("Creating match…");
      const ev = await api<{ id: string; day_ids: string[] }>("/admin/events", { method: "POST", json: {
        venue_id: venue.id, name: name.trim(), requires_cnic: cnic, category, home_team: home, away_team: away, match_format: format, match_number: number, series: series.trim() || null, day_starts_at: days.map(iso),
        sale_opens_at: opens ? iso(opens) : null, sale_closes_at: closes ? iso(closes) : null } });
      let n = 0; const total = ev.day_ids.length * active.length;
      for (const day of ev.day_ids) for (const x of active) {
        setBusy(`Setting up stands… ${++n}/${total}`);
        await api("/admin/inventory", { method: "POST", json: { event_day_id: day, enclosure_id: x.id, category_name: categoryName(x.category), price_pkr: Number(rows[x.id].price), capacity: Number(rows[x.id].cap) } });
      }
      if (publish) await api(`/admin/events/${ev.id}/publish?published=true`, { method: "POST" });
      router.push("/admin/matches");
    } catch (x) { setErr((x as Error).message + " The match may be partly created; check the Matches page."); setBusy(""); }
  }

  if (editing && !detail && !err) return (
    <div aria-busy="true"><Busy label="Loading match" /><Sk w={160} h={28} style={{ marginBottom: 22 }} />
      {[0, 1, 2].map((i) => <div key={i} className="card" style={{ marginBottom: 14 }} aria-hidden="true"><Sk w={140} h={16} style={{ marginBottom: 16 }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>{[0, 1, 2].map((j) => <div key={j}><Sk w={90} h={10} /><Sk h={40} r={8} style={{ marginTop: 8 }} /></div>)}</div></div>)}
    </div>);
  return (
    <form onSubmit={submit}>
      <h1>{editing ? "Edit match" : "New match"}</h1><ErrorNote e={err} />
      <section className="card sect">
        <h3>Match details</h3>
        <div className="field" role="group" aria-label="Category"><span>Category</span>
          <div className="tabs" style={{ margin: 0 }}>{(["men", "women"] as const).map((c) => <button key={c} type="button" className={`tab${category === c ? " on" : ""}`} aria-pressed={category === c} onClick={() => { setCategory(c); if (editing) setTitleEdited(false); }}>{c === "men" ? "Men" : "Women"}</button>)}</div>
        </div>
        <div className="formgrid">
          <div className="field"><span>Format</span><Select ariaLabel="Format" value={format} onChange={(v) => { setFormat(v); if (editing) setTitleEdited(false); }} options={FORMATS.map((f) => ({ value: f.value, label: f.label }))} /></div>
          <div className="field"><span>Match number (optional)</span><Select ariaLabel="Match number" searchable={false} value={number ? String(number) : ""} onChange={(v) => { setNumber(v ? Number(v) : null); if (editing) setTitleEdited(false); }} options={[{ value: "", label: "None" }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${ordinal(n)} ${FORMATS.find((f) => f.value === format)?.label ?? ""}` }))]} /></div>
          <div className="field"><span>Home team</span><Select ariaLabel="Home team" placeholder="Select team" value={home} onChange={(v) => { setHome(v); if (editing) setTitleEdited(false); }} options={TEAMS.map((t) => ({ value: t.code, label: t.name, icon: <Flag code={t.code} size={20} /> }))} /></div>
          <div className="field"><span>Opponent</span><Select ariaLabel="Opponent" placeholder="Select team" value={away} onChange={(v) => { setAway(v); if (editing) setTitleEdited(false); }} options={TEAMS.filter((t) => t.code !== home).map((t) => ({ value: t.code, label: t.name, icon: <Flag code={t.code} size={20} /> }))} /></div>
        </div>
        <label className="field"><span>Series / tour (optional)</span><input className="input" value={series} onChange={(e) => setSeries(e.target.value)} placeholder="England tour of Pakistan 2026" /></label>
        <label className="field"><span>Match title (shown to fans)</span><input className="input" value={name} onChange={(e) => { setName(e.target.value); setTitleEdited(true); }} />{titleEdited && <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 6 }} onClick={() => setTitleEdited(false)}>Reset to automatic title</button>}</label>
      </section>

      <section className="card sect">
        <h3>Schedule</h3>
        <div className="field" style={{ maxWidth: 320 }}><span>Venue</span><Select ariaLabel="Venue" disabled={editing} value={venueId} onChange={setVenueId} options={venues.map((v) => ({ value: v.id, label: v.name }))} /></div>
        <div className="small muted" style={{ marginBottom: 6 }}>Match days (start time, Pakistan time)</div>
        {days.map((d, i) => <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
          <input className="input" style={{ maxWidth: 260 }} type="datetime-local" aria-label={`Day ${i + 1}`} value={d} onChange={(e) => setDays(days.map((x, j) => (j === i ? e.target.value : x)))} />
          {days.length > 1 && !detail?.days.find((x) => x.id === dayIds[i])?.has_sales && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setDays(days.filter((_, j) => j !== i)); setDayIds(dayIds.filter((_, j) => j !== i)); }}>Remove</button>}
          {detail?.days.find((x) => x.id === dayIds[i])?.has_sales && <span className="small muted" style={{ alignSelf: "center" }}>Has bookings</span>}
        </div>)}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => { setDays([...days, ""]); setDayIds([...dayIds, null]); }}>Add a match day</button>
        {editing && <p className="small muted" style={{ marginBottom: 0 }}>Changing a match day's time doesn't notify people who already hold tickets.</p>}
      </section>

      <section className="card sect">
        <h3>Ticket sales</h3>
        <p className="small muted" style={{ margin: "0 0 10px" }}>Fans see "Tickets not open yet" until the opening time. Leave it blank to keep sales closed and open them later by editing the match.</p>
        <div className="formgrid">
          <label className="field"><span>Sales open (Pakistan time)</span><input className="input" type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} /><button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 6 }} onClick={() => setOpens(local(new Date().toISOString()))}>Open sales now</button></label>
          <label className="field"><span>Sales close (optional, Pakistan time)</span><input className="input" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} /></label>
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          <label><input type="checkbox" checked={cnic} onChange={(e) => setCnic(e.target.checked)} /> Require CNIC verification (one ticket per CNIC)</label>
          <label><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> {editing ? "Published (visible to fans)" : "Publish immediately (visible to fans)"}</label>
        </div>
      </section>

      <section className="card sect">
        <h3>Stands, prices and capacity</h3>
        <p className="small muted" style={{ margin: "0 0 10px" }}>Applied to every match day. {editing ? "A stand with bookings can't be switched off. Price changes apply to new bookings only." : ""} Capacity can't exceed the stand's physical capacity.</p>
        <div className="toolbar" aria-label="Set price by stand type">
          <span className="small muted">Set price by type:</span>
          {cats.map((c) => <label key={c} className="small" style={{ display: "flex", alignItems: "center", gap: 6 }}>{categoryName(c)}<input className="input" style={{ width: 90 }} type="number" min={0} aria-label={`Price for all ${categoryName(c)} stands`} onChange={(e) => setCatPrice(c, e.target.value)} /></label>)}
        </div>
        <div style={{ overflowX: "auto" }}><table className="t"><thead><tr><th>On sale</th><th>Stand</th><th>Type</th><th>Price (PKR)</th><th>Capacity</th></tr></thead><tbody>
          {venue?.enclosures.map((x) => { const r = rows[x.id]; if (!r) return null; return (
            <tr key={x.id}><td><input type="checkbox" aria-label={`${x.name} on sale`} disabled={editing && (held[x.id] ?? 0) > 0} checked={r.on} onChange={(e) => setRow(x.id, { on: e.target.checked })} /></td>
              <td><b>{x.name}</b></td><td>{x.category}</td>
              <td><input className="input" style={{ width: 110 }} type="number" min={0} disabled={!r.on} value={r.price} onChange={(e) => setRow(x.id, { price: e.target.value })} /></td>
              <td><input className="input" style={{ width: 100 }} type="number" min={1} max={x.capacity} disabled={!r.on} value={r.cap} onChange={(e) => setRow(x.id, { cap: e.target.value })} /> <span className="small muted">/ {x.capacity}</span></td></tr>); })}
        </tbody></table></div>
      </section>
      <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center" }}>
        <button className={`btn btn-primary${busy ? " busy" : ""}`} disabled={!!busy}>{busy || (editing ? "Save changes" : "Create match")}</button>
        <button type="button" className="btn btn-outline" onClick={() => router.push("/admin/matches")} disabled={!!busy}>Cancel</button>
      </div>
    </form>
  );
}
