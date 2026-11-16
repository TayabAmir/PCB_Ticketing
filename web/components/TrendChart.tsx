"use client";
import { useEffect, useRef, useState } from "react";
import { pkr } from "@/lib/format";

export interface DayPoint { date: string; tickets: number; revenue_pkr: number }

const day = (d: string, withMonth: boolean) => new Date(d).toLocaleDateString("en-GB", withMonth ? { day: "numeric", month: "short" } : { day: "numeric" });
const long = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

// Round the axis top to a tidy number (1, 2, 2.5 or 5 times a power of ten) with about 4 gridlines.
function niceTicks(max: number) {
  const m = Math.max(1, max); const p = 10 ** Math.floor(Math.log10(m / 4));
  let best = [0, m];
  for (const k of [1, 2, 2.5, 5, 10, 20]) {
    const step = k * p; const n = Math.ceil(m / step);
    if (n >= 3 && n <= 5 && (best.length === 2 || n * step < best[best.length - 1])) best = Array.from({ length: n + 1 }, (_, i) => Math.round(i * step));
  }
  return best;
}

/** Area line chart of tickets per day, with a hover guide and tooltip. */
export default function TrendChart({ data, height = 220 }: { data: DayPoint[]; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width))); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const L = 36, R = 12, T = 12, B = 26; const iw = w - L - R, ih = height - T - B;
  const ticks = niceTicks(Math.max(...data.map((d) => d.tickets)));
  const top = ticks[ticks.length - 1] || 1;
  const x = (i: number) => L + (data.length < 2 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => T + ih - (v / top) * ih;
  const pts = data.map((d, i) => [x(i), y(d.tickets)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
  const area = `${line}L${x(data.length - 1)},${T + ih}L${x(0)},${T + ih}Z`;
  const every = Math.max(1, Math.ceil(data.length / Math.floor(iw / 44)));
  const last = data.length - 1;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - L) / iw) * (data.length - 1));
    setHover(Math.min(last, Math.max(0, i)));
  };
  const h = hover !== null ? data[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(pts[hover][0], 80), w - 80) : 0;

  return (
    <div ref={wrap} className="trend-chart" style={{ height }}>
      <svg width={w} height={height} role="img" aria-label={`Tickets confirmed per day: ${data.map((d) => `${day(d.date, true)} ${d.tickets}`).join(", ")}`}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--g600)" stopOpacity=".22" /><stop offset="1" stopColor="var(--g600)" stopOpacity=".02" /></linearGradient></defs>
        {ticks.map((t) => <g key={t}>
          <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--line2)" : "var(--line)"} />
          <text x={L - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="tc-axis">{t.toLocaleString()}</text></g>)}
        {data.map((d, i) => (i % every === 0 || i === last) && (i === last || last - i >= every / 2 || i === 0) &&
          <text key={d.date} x={x(i)} y={height - 6} textAnchor="middle" className="tc-axis">{day(d.date, i === 0 || d.date.slice(5, 7) !== data[i - 1].date.slice(5, 7))}</text>)}
        <path d={area} fill="url(#trend-fill)" />
        <path d={line} fill="none" stroke="var(--g700)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && <line x1={pts[hover][0]} x2={pts[hover][0]} y1={T} y2={T + ih} stroke="var(--line2)" strokeDasharray="3 3" />}
        <circle cx={pts[last][0]} cy={pts[last][1]} r={4} fill="#fff" stroke="var(--g700)" strokeWidth={2} />
        {hover !== null && <circle cx={pts[hover][0]} cy={pts[hover][1]} r={5} fill="var(--g700)" stroke="#fff" strokeWidth={2} />}
      </svg>
      {h && hover !== null && <div className="tc-tip" style={pts[hover][1] > 80 ? { left: tipLeft, top: pts[hover][1] - 12, transform: "translate(-50%, -100%)" } : { left: tipLeft, top: pts[hover][1] + 14 }} role="status">
        <b>{long(h.date)}{hover === last ? " · so far" : ""}</b>
        <span><i className="num">{h.tickets.toLocaleString()}</i> tickets</span>
        <span className="num">{pkr(h.revenue_pkr)}</span></div>}
    </div>
  );
}

/** Total for the period plus change of the last 7 days against the 7 before. */
export function trendSummary(data: DayPoint[]) {
  const total = data.reduce((n, d) => n + d.tickets, 0);
  if (data.length < 14) return { total, change: null as number | null };
  const a = data.slice(-14, -7).reduce((n, d) => n + d.tickets, 0), b = data.slice(-7).reduce((n, d) => n + d.tickets, 0);
  return { total, change: a ? Math.round(((b - a) / a) * 100) : null };
}
