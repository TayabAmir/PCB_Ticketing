"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Availability } from "@/lib/types";

export const CAT_COLOR: Record<string, string> = { vvip: "#F2D23C", vip: "#2F6FB8", premium: "#2E8B3E", first: "#D63A32", general: "#E8923A", pavilion: "#BDBDBD" };
export const CAT_LABEL: Record<string, string> = { vvip: "VVIP", vip: "VIP", premium: "Premium", first: "First Class", general: "General", pavilion: "Main Pavilion" };

type Stand = { kind: "stand"; code: string; name: string; cat: string; a0: number; a1: number; gate: number | null };
type Strip = { kind: "strip"; name: string; a0: number; a1: number; gate: number };
const st = (code: string, name: string, cat: string, a0: number, a1: number, gate: number | null): Stand => ({ kind: "stand", code, name, cat, a0, a1, gate });
const sp = (name: string, a0: number, a1: number, gate: number): Strip => ({ kind: "strip", name, a0, a1, gate });

// Angles are degrees clockwise from 12 o'clock. Layout traced from the official Gaddafi Stadium plan.
const SEGMENTS: (Stand | Strip)[] = [
  sp("Wasim Akram", 17, 23, 9), sp("Saeed Anwar", 23, 29, 10),
  st("saeed-anwar", "Saeed Anwar", "premium", 29, 46, 10), st("sarfaraz-nawaz", "Sarfaraz Nawaz", "first", 46, 62, 11),
  sp("Sarfaraz Nawaz", 62, 67, 11), sp("Saeed Ahmed", 67, 72, 12),
  st("saeed-ahmed", "Saeed Ahmed", "general", 72, 87, 12), st("inzimam", "Inzimam", "general", 87, 102, 13),
  sp("Inzimam", 102, 107, 13), sp("Javed Miandad", 107, 112, 14),
  st("javed-miandad", "Javed Miandad", "first", 112, 130, 14), st("imran-khan", "Imran Khan", "vip", 130, 150, 15),
  sp("Imran Khan", 150, 155, 15), sp("Zaheer Abbas", 155, 160, 16),
  st("zaheer-abbas", "Zaheer Abbas", "vvip", 160, 174, 16), st("main-pavilion", "Main Pavilion", "pavilion", 174, 186, null),
  st("majid-khan", "Majid Khan", "vvip", 186, 200, 1), sp("Majid Khan", 200, 205, 1), sp("Fazal Mahmood", 205, 210, 2),
  st("fazal-mahmood", "Fazal Mahmood", "vip", 210, 230, 2), st("ah-kardar", "A.H. Kardar", "first", 230, 248, 3),
  sp("A.H. Kardar", 248, 253, 3), sp("Imtiaz Ahmed", 253, 258, 4),
  st("imtiaz-ahmed", "Imtiaz Ahmed", "general", 258, 273, 4), st("hanif-muhammad", "Hanif Muhammad", "general", 273, 288, 5),
  sp("Hanif Muhammad", 288, 293, 5), sp("Abdul Qadir", 293, 298, 6),
  st("abdul-qadir", "Abdul Qadir", "first", 298, 314, 6), st("rajas", "Raja's", "premium", 314, 331, 7),
  sp("Raja's", 331, 337, 7), sp("Waqar Younis", 337, 343, 8),
  st("waqar-younis", "Waqar Younis", "vvip", 343, 360, 8), st("wasim-akram", "Wasim Akram", "vvip", 0, 17, 9),
];

const CX = 300, CY = 300, R0 = 182, R1 = 236;
const pt = (r: number, a: number): [number, number] => { const t = (a * Math.PI) / 180; return [CX + r * Math.sin(t), CY - r * Math.cos(t)]; };
function arc(a0: number, a1: number, ra: number, rb: number) {
  const [p0, p1, p2, p3] = [pt(rb, a0), pt(rb, a1), pt(ra, a1), pt(ra, a0)];
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${p0}A${rb},${rb} 0 ${large} 1 ${p1}L${p2}A${ra},${ra} 0 ${large} 0 ${p3}Z`;
}
// Largest font size (up to max) at which the widest line still fits in `avail` px.
const fitFs = (lines: string[], avail: number, max: number, min = 4) => Math.max(min, Math.min(max, avail / (Math.max(...lines.map((l) => l.length)) * 0.68)));
const arcAvail = (ra: number, rb: number, a0: number, a1: number) => ((ra + rb) / 2) * ((a1 - a0) * Math.PI / 180) - 4;
// Rough width of a line in em for Inter semibold (wide m/w, narrow i/l/punctuation), so long names aren't over-shrunk.
const textEm = (t: string) => [...t].reduce((w, c) => w + (/[mwMW]/.test(c) ? 0.86 : /[ijlI.,'\s]/.test(c) ? 0.3 : /[frt]/.test(c) ? 0.42 : /[A-Z]/.test(c) ? 0.68 : 0.58), 0);
// Pick one line or one word per line, whichever gives the bigger text. `along` is the room for each line's length,
// `across` the room for the stacked lines.
function fitName(name: string, along: number, across: number, max: number, prefix: string[] = []) {
  const words = name.split(" ");
  const options = words.length > 1 ? [[...prefix, name], [...prefix, ...words]] : [[...prefix, name]];
  let best = { lines: options[0], fs: 0 };
  for (const lines of options) {
    const byLen = along / Math.max(...lines.map(textEm));
    const byStack = (across - (lines.length - 1) * 1.5) / lines.length;
    const fs = Math.min(max, byLen, byStack);
    if (fs > best.fs + 0.3) best = { lines, fs };
  }
  return { lines: best.lines, fs: Math.max(4, best.fs) };
}
const rad = (a0: number, a1: number) => (a1 - a0) * Math.PI / 180;

function Label({ a0, a1, ra, rb, lines, fill, fs, radial = false }: { a0: number; a1: number; ra: number; rb: number; lines: string[]; fill: string; fs: number; radial?: boolean }) {
  const m = (a0 + a1) / 2; const [x, y] = pt((ra + rb) / 2, m);
  // Tangent text for stands; radial text (running across the strip) for narrow entrance strips.
  const flip = radial ? m > 180 : m > 90 && m < 270;
  const rot = radial ? (flip ? m + 90 : m - 90) : flip ? m + 180 : m;
  return <>{lines.map((t, i) => {
    const off = (i - (lines.length - 1) / 2) * (fs + 1.5);
    return <text key={i} transform={`translate(${x},${y}) rotate(${rot})`} y={off} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fontWeight={t === "Sold out" ? 400 : 600} fill={fill} pointerEvents="none">{t}</text>;
  })}</>;
}

export interface BlockInfo { code: string; tier: number; col: number; free: number; total: number; picked: number }
type View = { rot: number; cx: number; cy: number; size: number };
const HOME: View = { rot: 0, cx: CX, cy: CY, size: 600 };
const THIN = R0 + 26;
const TOP_VVIP = new Set(["waqar-younis", "wasim-akram"]);

/** Angles and radii of a stand (front tier is the inner ring). */
export function standGeom(code: string) {
  const s = SEGMENTS.find((x): x is Stand => x.kind === "stand" && x.code === code);
  return s ? { a0: s.a0, a1: s.a1, ra: R0, rb: TOP_VVIP.has(code) ? THIN : R1, cat: s.cat } : null;
}
const rotPt = ([x, y]: [number, number], deg: number): [number, number] => {
  const t = (deg * Math.PI) / 180, dx = x - CX, dy = y - CY;
  return [CX + dx * Math.cos(t) - dy * Math.sin(t), CY + dx * Math.sin(t) + dy * Math.cos(t)];
};
/** Rotate the stadium so the stand sits at the bottom with the pitch above it, and frame it. */
function focusView(code: string): View {
  const g = standGeom(code)!;
  const m = (g.a0 + g.a1) / 2;
  let rot = 180 - m; rot = ((rot + 540) % 360) - 180;
  const pts: [number, number][] = [];
  for (let k = 0; k <= 8; k++) { const a = g.a0 + ((g.a1 - g.a0) * k) / 8; pts.push(rotPt(pt(g.ra, a), rot), rotPt(pt(g.rb, a), rot)); }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y1] = [Math.min(...xs), Math.max(...xs), Math.max(...ys)];
  const y0 = Math.min(...ys) - (y1 - Math.min(...ys)) * 0.45;  // a strip of pitch above the stand for context
  const size = Math.max(x1 - x0, y1 - y0) * 1.18;
  return { rot, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 + size * 0.02, size };
}
/** Split a stand into tiers (front/back) and columns of blocks; column 1 is on the left when the stand is at the bottom. */
function blockArc(code: string, b: BlockInfo, tiers: number, cols: number) {
  const g = standGeom(code)!;
  const w = (g.a1 - g.a0) / cols, gap = Math.min(0.14, w * 0.03);
  const a1 = g.a1 - b.col * w - gap, a0 = g.a1 - (b.col + 1) * w + gap;
  const depth = (g.rb - g.ra) / tiers;
  return { a0, a1, ra: g.ra + b.tier * depth + (b.tier ? 0.6 : 0), rb: g.ra + (b.tier + 1) * depth - (b.tier < tiers - 1 ? 0.6 : 0) };
}
// Fast start, soft landing: feels like a camera move rather than a slide.
const ease = (t: number) => 1 - Math.pow(1 - t, 4);
const lerpView = (from: View, to: View, p: number): View => {
  let dRot = to.rot - from.rot; dRot = ((dRot + 540) % 360) - 180;
  return { rot: from.rot + dRot * p, cx: from.cx + (to.cx - from.cx) * p, cy: from.cy + (to.cy - from.cy) * p, size: from.size * Math.pow(to.size / from.size, p) };
};
/** The camera as one CSS transform on the <svg> (origin = stadium centre). Percent translate keeps it size-independent. */
const camCss = (v: View) => {
  const k = 600 / v.size;
  return `translate(${(-k * (v.cx - CX) / 6).toFixed(4)}%, ${(-k * (v.cy - CY) / 6).toFixed(4)}%) scale(${k.toFixed(5)}) rotate(${v.rot.toFixed(3)}deg)`;
};

export default function StadiumMap({ venue, stands, selected, onSelect, focus = null, blocks = [], onBlock }: {
  venue: string; stands: Availability[]; selected: string | null; onSelect: (code: string) => void;
  focus?: string | null; blocks?: BlockInfo[]; onBlock?: (code: string) => void;
}) {
  const byCode = useMemo(() => Object.fromEntries(stands.map((s) => [s.stand_code, s])), [stands]);
  const selGate = selected ? byCode[selected]?.gate_number ?? null : null;
  const strips = SEGMENTS.filter((s): s is Strip => s.kind === "strip");
  const gates = useMemo(() => Array.from({ length: 16 }, (_, i) => {
    const n = i + 1; const s = strips.find((x) => x.gate === n)!; return { n, p: pt(R1 + 24, (s.a0 + s.a1) / 2) };
  }), [strips]);

  // Zoom + rotate between the whole stadium and one stand. The map is drawn once; only a CSS transform on the <svg>
  // moves, as a Web Animation the browser runs on the GPU (no React re-render per frame). The path is precomputed in
  // keyframes so the zoom is even (geometric scale) and the stand stays on a straight line into view.
  const svgRef = useRef<SVGSVGElement>(null);
  const [settled, setSettled] = useState(true);
  const cam = useRef<{ from: View; to: View; t0: number; dur: number; anim?: Animation }>({ from: HOME, to: HOME, t0: 0, dur: 0 });
  const target = useMemo(() => (focus && standGeom(focus) ? focusView(focus) : HOME), [focus]);
  const rotRef = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const el = svgRef.current, g = rotRef.current; if (!el || !g) return;
    const c = cam.current;
    // At rest the camera is a real viewBox + rotation, so the browser redraws the vectors sharply at any zoom.
    // While moving it is a CSS transform on the GPU (fast, may be soft for a moment). Both describe the same view,
    // so swapping between them in one frame is invisible.
    const rest = (v: View) => {
      el.style.transform = "";
      el.setAttribute("viewBox", `${v.cx - v.size / 2} ${v.cy - v.size / 2} ${v.size} ${v.size}`);
      g.setAttribute("transform", `rotate(${v.rot} ${CX} ${CY})`);
    };
    const moving = (v: View) => { el.setAttribute("viewBox", "0 0 600 600"); g.removeAttribute("transform"); el.style.transform = camCss(v); };
    const now = performance.now();
    const from = c.dur ? lerpView(c.from, c.to, ease(Math.min(1, (now - c.t0) / c.dur))) : c.to;  // mid-flight? start from where it is
    c.anim?.cancel();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce || (from.size === target.size && from.cx === target.cx && from.rot === target.rot) ? 0 : 620;
    const kIn = 600 / target.size, kOut = 600 / from.size;
    Object.assign(c, { from, to: target, t0: now, dur, anim: undefined });
    if (!dur) { el.style.setProperty("--k", String(kIn)); rest(target); setSettled(true); return; }
    el.style.setProperty("--k", String(Math.max(kIn, kOut)));  // thin outlines for the most zoomed-in end
    setSettled(false);
    moving(target);
    const N = 36;
    const frames = Array.from({ length: N + 1 }, (_, i) => ({ transform: camCss(lerpView(from, target, ease(i / N))), offset: i / N }));
    const anim = el.animate(frames, { duration: dur, easing: "linear" });
    c.anim = anim;
    anim.onfinish = () => { el.style.setProperty("--k", String(kIn)); rest(target); c.dur = 0; c.anim = undefined; setSettled(true); };
  }, [target]);

  const tiers = blocks.length ? Math.max(...blocks.map((b) => b.tier)) + 1 : 1;
  const cols = blocks.length ? Math.max(...blocks.map((b) => b.col)) + 1 : 1;
  // Block labels are in map units; on narrow screens make them a bit larger so they stay readable.
  const [px, setPx] = useState(600);
  useEffect(() => {
    const el = svgRef.current?.parentElement; if (!el) return;
    const ro = new ResizeObserver(([e]) => setPx(e.contentRect.width || 600)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fs = (target.size / 28) * Math.min(1.6, Math.max(1, 560 / px));

  const renderSeg = (s: Stand | Strip, i: number) => {
        if (s.kind === "strip") return (
          <g key={i} className="strip"><path d={arc(s.a0, s.a1, R0, R1)} fill="#f4f4f2" stroke="#9aa39d" strokeWidth={0.8} />
            <Label a0={s.a0} a1={s.a1} ra={R0} rb={R1} fill="#333" radial {...fitName(s.name, R1 - R0 - 8, ((R0 + R1) / 2) * rad(s.a0, s.a1) - 3, 8)} /></g>);
        const row = byCode[s.code];
        const out = !row || row.available <= 0;
        const rb = TOP_VVIP.has(s.code) ? THIN : R1;
        const dark = s.cat === "vvip" || s.cat === "pavilion";
        const { lines, fs } = fitName(s.name, R0 * rad(s.a0, s.a1) - 8, rb - R0 - 6, 10.5, out && row ? ["Sold out"] : []);
        const isFocus = focus === s.code;
        return (
          <g key={i} className={`seg${out ? " out" : ""}${selected === s.code ? " sel" : ""}${isFocus ? " foc" : ""}`}
             role="button" aria-label={`${s.name}${out ? ", unavailable" : ""}`} tabIndex={out || isFocus ? -1 : 0}
             onClick={() => !out && !isFocus && onSelect(s.code)} onKeyDown={(e) => { if (!out && !isFocus && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(s.code); } }}>
            <title>{s.name}</title>
            <path d={arc(s.a0, s.a1, R0, rb)} fill={CAT_COLOR[s.cat]} />
            {selected === s.code && !focus && <>
              {/* Selection ring drawn inside the stand's own outline (clipped), so nothing next to it can cover it. */}
              <clipPath id={`clip-${s.code}`}><path d={arc(s.a0, s.a1, R0, rb)} /></clipPath>
              <path d={arc(s.a0, s.a1, R0, rb)} clipPath={`url(#clip-${s.code})`} pointerEvents="none" style={{ fill: "none", stroke: "var(--g900)", strokeWidth: 7, strokeLinejoin: "miter" }} />
            </>}
            <Label a0={s.a0} a1={s.a1} ra={R0} rb={rb} lines={lines} fill={dark ? "#3a2f00" : "#fff"} fs={fs} />
          </g>);
  };

  const fg = focus ? standGeom(focus) : null;
  return (
    <div className="smap-cam">
    <svg ref={svgRef} viewBox="0 0 600 600" role="img" aria-label={focus ? `${byCode[focus]?.stand_name ?? ""} stand, blocks` : `${venue} stand map`} className={`smap${focus ? " focus" : ""}${settled ? " settled" : ""}`}>
      <g ref={rotRef}>
        <defs><clipPath id="pitch"><circle cx={CX} cy={CY} r={172} /></clipPath></defs>
        <circle cx={CX} cy={CY} r={174} fill="#4f9a4a" />
        <g clipPath="url(#pitch)">{Array.from({ length: 14 }, (_, b) => <rect key={b} x={128 + b * 24.6} y={120} width={24.6} height={360} fill={b % 2 ? "#58a352" : "#4a9145"} />)}</g>
        <circle cx={CX} cy={CY} r={172} fill="none" stroke="#3f8a3d" strokeWidth={2} />
        <rect x={236} y={214} width={128} height={172} rx={22} fill="none" stroke="#8fc686" />
        <rect x={288} y={262} width={24} height={76} fill="#c9b79c" />
        <g className="pitch-t">
          <text x={300} y={168} textAnchor="middle" fontSize={26} fontWeight={600} fill="#fff">GADDAFI</text>
          <text x={300} y={196} textAnchor="middle" fontSize={26} fontWeight={600} fill="#fff">STADIUM</text>
          <text x={300} y={450} textAnchor="middle" fontSize={24} fontWeight={600} fill="#fff">LAHORE</text>
        </g>

        {SEGMENTS.map((s, i) => (s.kind === "stand" && s.code === selected ? null : renderSeg(s, i)))}

        <g className="gal">
          {[[343, 355], [5, 17], [355, 365]].map(([a, b], i) => <path key={i} d={arc(a, b, R0 + 26, R0 + 40)} fill="#bdbdbd" stroke="#fff" />)}
          <Label a0={343} a1={355} ra={R0 + 26} rb={R0 + 40} lines={["Gallery 2"]} fill="#333" fs={fitFs(["Gallery 2"], arcAvail(R0 + 26, R0 + 40, 343, 355), 6.2)} />
          <Label a0={5} a1={17} ra={R0 + 26} rb={R0 + 40} lines={["Gallery 1"]} fill="#333" fs={fitFs(["Gallery 1"], arcAvail(R0 + 26, R0 + 40, 5, 17), 6.2)} />
          <Label a0={355} a1={365} ra={R0 + 26} rb={R0 + 40} lines={["VVIP"]} fill="#222" fs={7.5} />
          {([[343, 354, "Entrance A"], [354, 366, "Far End Pavilion"], [6, 17, "Entrance B"]] as [number, number, string][]).map(([a, b, t]) => (
            <g key={t}><path d={arc(a, b, R0 + 40, R1)} fill="#f4f4f2" stroke="#9aa39d" strokeWidth={0.8} /><Label a0={a} a1={b} ra={R0 + 40} rb={R1} lines={[t]} fill="#333" fs={fitFs([t], arcAvail(R0 + 40, R1, a, b), 5.6)} /></g>))}
        </g>

        {SEGMENTS.map((s, i) => (s.kind === "stand" && s.code === selected ? renderSeg(s, i) : null))}

        {focus && fg && blocks.map((b) => {
          const g = blockArc(focus, b, tiers, cols); const out = b.free <= 0;
          return (
            <path key={b.code} data-block={b.code} d={arc(g.a0, g.a1, g.ra, g.rb)} className={`blk${out ? " out" : ""}${b.picked ? " picked" : ""}`}
              fill={out ? "#cfd3d0" : CAT_COLOR[fg.cat]} role="button" tabIndex={out ? -1 : 0}
              aria-label={`Block ${b.code}, ${out ? "sold out" : `${b.free} seats left`}`}
              onClick={() => !out && onBlock?.(b.code)} onKeyDown={(e) => { if (!out && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onBlock?.(b.code); } }}>
              <title>{`Block ${b.code} · ${out ? "sold out" : `${b.free} seats left`}`}</title></path>);
        })}

        <g className="gates">
          {gates.map(({ n, p }) => (
            <g key={n} className={`gate${selGate === n ? " on" : ""}`} aria-hidden="true">
              <circle cx={p[0]} cy={p[1]} r={12} />
              <text x={p[0]} y={p[1]} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600} fill="#fff">{n}</text>
            </g>))}
        </g>
        {focus && fg && <g className="blk-labels" aria-hidden="true">
          {blocks.map((b) => {
            const g = blockArc(focus, b, tiers, cols);
            const [x, y] = pt((g.ra + g.rb) / 2, (g.a0 + g.a1) / 2);
            const dark = fg.cat === "vvip" || fg.cat === "pavilion" || b.free <= 0;
            return <g key={b.code} fill={dark ? "#2b2a1a" : "#fff"} pointerEvents="none" transform={`rotate(${-target.rot} ${x} ${y})`}>
              <text x={x} y={y - fs * 0.15} textAnchor="middle" fontSize={fs} fontWeight={700}>{b.code}</text>
              <text x={x} y={y + fs * 0.95} textAnchor="middle" fontSize={fs * 0.56} fontWeight={500}>{(() => { const full = b.free <= 0 ? "Sold out" : b.picked ? `${b.picked} picked` : `${b.free} left`;
                const room = ((g.ra + g.rb) / 2) * rad(g.a0, g.a1) * 0.9;  // block width in map units
                return full.length * fs * 0.56 * 0.56 <= room ? full : b.free <= 0 ? "Full" : b.picked ? `✓${b.picked}` : String(b.free); })()}</text>
            </g>;
          })}
        </g>}
      </g>

    </svg>
    </div>
  );
}
