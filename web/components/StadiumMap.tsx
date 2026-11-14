"use client";
import { useMemo } from "react";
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

function Label({ a0, a1, ra, rb, lines, fill, fs, radial = false }: { a0: number; a1: number; ra: number; rb: number; lines: string[]; fill: string; fs: number; radial?: boolean }) {
  const m = (a0 + a1) / 2; const [x, y] = pt((ra + rb) / 2, m);
  // Tangent text for stands; radial text (running across the strip) for narrow entrance strips.
  const flip = radial ? m > 180 : m > 90 && m < 270;
  const rot = radial ? (flip ? m + 90 : m - 90) : flip ? m + 180 : m;
  return <>{lines.map((t, i) => {
    const off = (i - (lines.length - 1) / 2) * (fs + 1.5);
    return <text key={i} transform={`translate(${x},${y}) rotate(${rot})`} y={off} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fontWeight={i === 0 ? 600 : 400} fill={fill} pointerEvents="none">{t}</text>;
  })}</>;
}

export default function StadiumMap({ venue, stands, selected, onSelect }: { venue: string; stands: Availability[]; selected: string | null; onSelect: (code: string) => void }) {
  const byCode = useMemo(() => Object.fromEntries(stands.map((s) => [s.stand_code, s])), [stands]);
  const selGate = selected ? byCode[selected]?.gate_number ?? null : null;
  const strips = SEGMENTS.filter((s): s is Strip => s.kind === "strip");
  const gates = useMemo(() => Array.from({ length: 16 }, (_, i) => {
    const n = i + 1; const s = strips.find((x) => x.gate === n)!; return { n, p: pt(R1 + 24, (s.a0 + s.a1) / 2) };
  }), [strips]);
  const THIN = R0 + 26;

  const renderSeg = (s: Stand | Strip, i: number) => {
        if (s.kind === "strip") return (
          <g key={i}><path d={arc(s.a0, s.a1, R0, R1)} fill="#f4f4f2" stroke="#9aa39d" strokeWidth={0.8} />
            <Label a0={s.a0} a1={s.a1} ra={R0} rb={R1} lines={[s.name]} fill="#333" fs={fitFs([s.name], R1 - R0 - 8, 6.3)} radial /></g>);
        const row = byCode[s.code];
        const out = !row || row.available <= 0;
        const top = s.cat === "vvip" && (s.code === "waqar-younis" || s.code === "wasim-akram");
        const rb = top ? THIN : R1;
        const dark = s.cat === "vvip" || s.cat === "pavilion";
        const lines = s.cat === "pavilion" ? ["Main", "Pavilion"] : top ? s.name.split(" ") : out && row ? ["Sold out", s.name] : [s.name];
        const fs = fitFs(lines, arcAvail(R0, rb, s.a0, s.a1) - 8, s.cat === "general" ? 7.5 : 8.5);
        return (
          <g key={i} className={`seg${out ? " out" : ""}${selected === s.code ? " sel" : ""}`}
             role="button" aria-label={`${s.name}${out ? ", unavailable" : ""}`} tabIndex={out ? -1 : 0}
             onClick={() => !out && onSelect(s.code)} onKeyDown={(e) => { if (!out && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(s.code); } }}>
            <title>{s.name}</title>
            <path d={arc(s.a0, s.a1, R0, rb)} fill={CAT_COLOR[s.cat]} />
            {selected === s.code && <>
              {/* Selection ring drawn inside the stand's own outline (clipped), so nothing next to it can cover it. */}
              <clipPath id={`clip-${s.code}`}><path d={arc(s.a0, s.a1, R0, rb)} /></clipPath>
              <path d={arc(s.a0, s.a1, R0, rb)} clipPath={`url(#clip-${s.code})`} pointerEvents="none" style={{ fill: "none", stroke: "var(--g900)", strokeWidth: 7, strokeLinejoin: "miter" }} />
            </>}
            <Label a0={s.a0} a1={s.a1} ra={R0} rb={rb} lines={lines} fill={dark ? "#3a2f00" : "#fff"} fs={fs} />
          </g>);
  };

  return (
    <svg viewBox="0 0 600 600" role="img" aria-label={`${venue} stand map`} style={{ width: "100%", maxWidth: 640, height: "auto", display: "block", margin: "0 auto" }}>
      <defs><clipPath id="pitch"><circle cx={CX} cy={CY} r={172} /></clipPath></defs>
      <circle cx={CX} cy={CY} r={174} fill="#4f9a4a" />
      <g clipPath="url(#pitch)">{Array.from({ length: 14 }, (_, b) => <rect key={b} x={128 + b * 24.6} y={120} width={24.6} height={360} fill={b % 2 ? "#58a352" : "#4a9145"} />)}</g>
      <circle cx={CX} cy={CY} r={172} fill="none" stroke="#3f8a3d" strokeWidth={2} />
      <rect x={236} y={214} width={128} height={172} rx={22} fill="none" stroke="#8fc686" />
      <rect x={288} y={262} width={24} height={76} fill="#c9b79c" />
      <text x={300} y={168} textAnchor="middle" fontSize={26} fontWeight={600} fill="#fff">GADDAFI</text>
      <text x={300} y={196} textAnchor="middle" fontSize={26} fontWeight={600} fill="#fff">STADIUM</text>
      <text x={300} y={450} textAnchor="middle" fontSize={24} fontWeight={600} fill="#fff">LAHORE</text>

      {SEGMENTS.map((s, i) => (s.kind === "stand" && s.code === selected ? null : renderSeg(s, i)))}

      <g>
        {[[343, 355], [5, 17], [355, 365]].map(([a, b], i) => <path key={i} d={arc(a, b, R0 + 26, R0 + 40)} fill="#bdbdbd" stroke="#fff" />)}
        <Label a0={343} a1={355} ra={R0 + 26} rb={R0 + 40} lines={["Gallery 2"]} fill="#333" fs={fitFs(["Gallery 2"], arcAvail(R0 + 26, R0 + 40, 343, 355), 6.2)} />
        <Label a0={5} a1={17} ra={R0 + 26} rb={R0 + 40} lines={["Gallery 1"]} fill="#333" fs={fitFs(["Gallery 1"], arcAvail(R0 + 26, R0 + 40, 5, 17), 6.2)} />
        <Label a0={355} a1={365} ra={R0 + 26} rb={R0 + 40} lines={["VVIP"]} fill="#222" fs={7.5} />
        {([[343, 354, "Entrance A"], [354, 366, "Far End Pavilion"], [6, 17, "Entrance B"]] as [number, number, string][]).map(([a, b, t]) => (
          <g key={t}><path d={arc(a, b, R0 + 40, R1)} fill="#f4f4f2" stroke="#9aa39d" strokeWidth={0.8} /><Label a0={a} a1={b} ra={R0 + 40} rb={R1} lines={[t]} fill="#333" fs={fitFs([t], arcAvail(R0 + 40, R1, a, b), 5.6)} /></g>))}
      </g>

      {SEGMENTS.map((s, i) => (s.kind === "stand" && s.code === selected ? renderSeg(s, i) : null))}

      {gates.map(({ n, p }) => (
        <g key={n} className={`gate${selGate === n ? " on" : ""}`} aria-hidden="true">
          <circle cx={p[0]} cy={p[1]} r={12} />
          <text x={p[0]} y={p[1]} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600} fill="#fff">{n}</text>
        </g>))}
    </svg>
  );
}
