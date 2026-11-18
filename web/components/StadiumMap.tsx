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
/** How long the block outlines show after the zoom before the real blocks appear. */
export const GHOST_MS = 450;
const GHOST_FILL = "#d5ded8";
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
/** Block grid for a stand of this size, same rule as the server (about 300 seats a block, two tiers from 4 blocks). */
function ghostLayout(capacity: number): BlockInfo[] {
  const n = Math.max(1, Math.ceil(capacity / 300)), tiers = n >= 4 ? 2 : 1, cols = Math.ceil(n / tiers);
  return Array.from({ length: tiers * cols }, (_, i) => ({ code: `g${i}`, tier: Math.floor(i / cols), col: i % cols, free: 0, total: 0, picked: 0 }));
}
/** Ghost block outlines (path strings) for a stand, in map units. */
function ghostPaths(code: string, capacity: number): string[] {
  const gl = ghostLayout(capacity), gt = Math.max(...gl.map((b) => b.tier)) + 1, gc = Math.max(...gl.map((b) => b.col)) + 1;
  return gl.map((b) => { const a = blockArc(code, b, gt, gc); return arc(a.a0, a.a1, a.ra, a.rb); });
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

// ---------- canvas copy of the map, used only while the camera moves ----------
type Item = { el: object; delay?: number; block?: boolean; kind: "path" | "text"; path?: Path2D; m: DOMMatrix; clip?: { path: Path2D; m: DOMMatrix };
  fill: string | null; stroke: string | null; sw: number; kScaled: boolean; join: CanvasLineJoin;
  text?: string; font?: string; align?: CanvasTextAlign; base?: CanvasTextBaseline; x?: number; y?: number; a0: number; a1: number };

/** How visible a map item is for a given focused stand (mirrors the .smap.focus CSS rules). */
function dimFor(el: Element, focus: string | null): number {
  if (!focus) return 1;
  if (el.closest(".gates") || el.closest(".pitch-t")) return 0;
  const inLabelled = el.closest(".seg, .strip, .gal");
  if (!inLabelled) return 1;  // pitch
  if (el.tagName === "text") return 0;
  return (inLabelled as HTMLElement).dataset.code === focus ? 1 : 0.22;
}

const num = (el: Element, a: string) => parseFloat(el.getAttribute(a) ?? "0") || 0;
function shapeOf(el: Element): Path2D | null {
  const t = el.tagName;
  if (t === "path") return new Path2D(el.getAttribute("d") ?? "");
  const p = new Path2D();
  if (t === "circle") { p.arc(num(el, "cx"), num(el, "cy"), num(el, "r"), 0, Math.PI * 2); return p; }
  if (t === "rect") {
    const [x, y, w, h, rx] = [num(el, "x"), num(el, "y"), num(el, "width"), num(el, "height"), num(el, "rx")];
    if (rx && "roundRect" in p) p.roundRect(x, y, w, h, rx); else p.rect(x, y, w, h);
    return p;
  }
  return null;
}

/** Reads the drawn shapes and labels of the map (in map units), skipping blocks, which only appear once the camera stops. */
function sceneOf(root: SVGGElement, fromFocus: string | null, toFocus: string | null, last: Map<object, number>, withBlocks = false): Item[] {
  const inv = root.getCTM()!.inverse();
  const rel = (e: Element) => { const m = inv.multiply((e as SVGGraphicsElement).getCTM()!); return new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]); };
  const out: Item[] = [];
  root.querySelectorAll("path, circle, rect, text").forEach((el) => {
    const isBlock = el.classList.contains("blk") || !!el.closest(".blk-labels");
    if (el.closest("defs, clipPath") || (isBlock && !withBlocks) || (el.closest(".blk-ghosts") && !withBlocks)) return;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return;
    let clip: Item["clip"];
    const owner = el.closest("[clip-path]");
    if (owner) {
      const id = /url\(["']?#([^"')]+)/.exec(owner.getAttribute("clip-path") ?? "")?.[1];
      const shape = id ? root.ownerDocument.getElementById(id)?.firstElementChild : null;
      const cp = shape ? shapeOf(shape) : null;
      if (cp) clip = { path: cp, m: rel(owner) };
    }
    const paint = (v: string) => (v === "none" || !v ? null : v);
    // Use the drawn colour, not a passing CSS state: the picked stand turns white under its blocks only once the camera stops.
    const fill = el.closest(".seg.out") && el.tagName === "path" ? "#cfd3d0" : el.getAttribute("fill") ?? cs.fill;
    const base = { el, m: rel(el), clip, fill: paint(fill), stroke: paint(cs.stroke), sw: parseFloat(cs.strokeWidth) || 0,
      kScaled: el.matches(".seg path, .strip path, .gal path") && !(el as SVGElement).style.strokeWidth, join: (cs.strokeLinejoin as CanvasLineJoin) || "miter",
      a0: last.get(el) ?? dimFor(el, fromFocus), a1: dimFor(el, toFocus), block: isBlock };
    if (base.kScaled) base.sw = 1;  // these outlines are 1 screen px at any zoom
    if (el.tagName === "text") {
      const anchor = cs.textAnchor, db = el.getAttribute("dominant-baseline") ?? "";
      out.push({ ...base, kind: "text", text: el.textContent ?? "", x: num(el, "x"), y: num(el, "y"),
        font: `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, align: anchor === "middle" ? "center" : anchor === "end" ? "right" : "left",
        base: db === "middle" || db === "central" ? "middle" : "alphabetic" });
    } else {
      const path = shapeOf(el); if (path) out.push({ ...base, kind: "path", path });
    }
  });
  return out;
}

function drawItem(ctx: CanvasRenderingContext2D, it: Item, k: number) {
  if (it.kind === "text") {
    if (!it.fill) return;
    ctx.font = it.font!; ctx.textAlign = it.align!; ctx.textBaseline = it.base!; ctx.fillStyle = it.fill;
    ctx.fillText(it.text!, it.x!, it.y!);
    return;
  }
  if (it.fill) { ctx.fillStyle = it.fill; ctx.fill(it.path!); }
  if (it.stroke && it.sw > 0) { ctx.strokeStyle = it.stroke; ctx.lineJoin = it.join; ctx.lineWidth = it.kScaled ? it.sw / k : it.sw; ctx.stroke(it.path!); }
}

export default function StadiumMap({ venue, stands, selected, onSelect, focus = null, blocks = [], onBlock, spin = false }: {
  venue: string; stands: Availability[]; selected: string | null; onSelect: (code: string) => void;
  focus?: string | null; blocks?: BlockInfo[]; onBlock?: (code: string) => void;
  /** Blocks view: allow turning to the neighbouring stand by dragging, swiping, sideways scrolling or arrow keys. */
  spin?: boolean;
}) {
  const byCode = useMemo(() => Object.fromEntries(stands.map((s) => [s.stand_code, s])), [stands]);
  const capRef = useRef<Record<string, number>>({});
  capRef.current = Object.fromEntries(stands.map((s) => [s.stand_code, s.capacity]));
  const selGate = selected ? byCode[selected]?.gate_number ?? null : null;
  const strips = SEGMENTS.filter((s): s is Strip => s.kind === "strip");
  const gates = useMemo(() => Array.from({ length: 16 }, (_, i) => {
    const n = i + 1; const s = strips.find((x) => x.gate === n)!; return { n, p: pt(R1 + 24, (s.a0 + s.a1) / 2) };
  }), [strips]);

  // Zoom + rotate between the whole stadium and one stand. While moving, the map is painted onto a <canvas> every
  // frame at the exact zoom (sharp and cheap: about a hundred shapes), with the other stands fading at the same pace.
  // Moving the SVG itself made the browser re-rasterise the whole map at a growing size each frame, which stuttered.
  // At rest the SVG is shown again with a real viewBox, so it stays sharp and clickable.
  const svgRef = useRef<SVGSVGElement>(null);
  const rotRef = useRef<SVGGElement>(null);
  const canRef = useRef<HTMLCanvasElement>(null);
  const [settled, setSettled] = useState(true);
  // After the camera stops, the grey outlines shimmer for a moment before the real blocks fade in over them.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!settled || !focus) { setReady(false); return; }
    const t = setTimeout(() => setReady(true), GHOST_MS); return () => clearTimeout(t);
  }, [settled, focus]);
  const cam = useRef<{ from: View; to: View; t0: number; dur: number; raf: number; timer: number; alpha: Map<object, number>; focus: string | null;
    drag: Item[] | null; dragBlocks: Item[] }>(
    { from: HOME, to: HOME, t0: 0, dur: 0, raf: 0, timer: 0, alpha: new Map(), focus: null, drag: null, dragBlocks: [] });
  const target = useMemo(() => (focus && standGeom(focus) ? focusView(focus) : HOME), [focus]);
  const targetRef = useRef(target); targetRef.current = target;

  // ---- camera helpers (refs only, so they are safe to call from event handlers) ----
  const rest = (v: View) => {
    const el = svgRef.current!, g = rotRef.current!;
    el.setAttribute("viewBox", `${v.cx - v.size / 2} ${v.cy - v.size / 2} ${v.size} ${v.size}`);
    g.setAttribute("transform", `rotate(${v.rot} ${CX} ${CY})`);
    el.style.setProperty("--k", String(600 / v.size));
  };
  const show = (canvas: boolean) => { canRef.current!.style.visibility = canvas ? "visible" : "hidden"; svgRef.current!.style.visibility = canvas ? "hidden" : ""; };
  const prep = () => {
    const cv = canRef.current!, box = cv.parentElement!.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(box.width * dpr);
    if (cv.width !== w) { cv.width = w; cv.height = w; }
    return cv.getContext("2d")!;
  };
  /** Paint one frame of the canvas copy: camera view v, fades at progress e (0..1). */
  const paint = (items: Item[], v: View, e: number) => {
    const ctx = prep(), W = canRef.current!.width, k = 600 / v.size, c = cam.current;
    const camM = new DOMMatrix().translate(W / 2, W / 2).scale(W / v.size).translate(-v.cx, -v.cy).translate(CX, CY).rotate(v.rot).translate(-CX, -CY);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, W);
    for (const it of items) {
      const q = it.delay ? Math.max(0, (e - it.delay) / (1 - it.delay)) : e;
      const a = it.a0 + (it.a1 - it.a0) * q; c.alpha.set(it.el, a);
      if (a <= 0.003) continue;
      ctx.save();
      if (it.clip) { ctx.setTransform(camM.multiply(it.clip.m)); ctx.clip(it.clip.path); }
      ctx.setTransform(camM.multiply(it.m)); ctx.globalAlpha = a;
      drawItem(ctx, it, k);
      ctx.restore();
    }
  };
  /** Move the camera from -> to on the canvas, then show the sharp SVG at `to`. */
  const run = (from: View, to: View, items: Item[], dur: number) => {
    const c = cam.current;
    cancelAnimationFrame(c.raf); clearTimeout(c.timer);
    Object.assign(c, { from, to, t0: performance.now(), dur });
    const finish = () => { cancelAnimationFrame(c.raf); clearTimeout(c.timer); rest(to); show(false); c.dur = 0; c.alpha.clear(); setSettled(true); };
    const frame = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - c.t0) / dur)), e = ease(p);
      paint(items, lerpView(from, to, e), e);
      if (p < 1) c.raf = requestAnimationFrame(frame); else finish();
    };
    frame(c.t0); show(true);  // first frame drawn before the swap, so there is no flash
    c.raf = requestAnimationFrame(frame);
    c.timer = window.setTimeout(finish, dur + 400);  // if frames are paused (hidden tab), still end on the sharp map
  };
  const current = (): View => { const c = cam.current; return c.dur ? lerpView(c.from, c.to, ease(Math.min(1, (performance.now() - c.t0) / c.dur))) : c.to; };

  useLayoutEffect(() => {
    if (!svgRef.current || !rotRef.current || !canRef.current) return;
    const c = cam.current;
    const from = current();  // mid-flight or mid-drag? start from where it is
    cancelAnimationFrame(c.raf); clearTimeout(c.timer);
    const prevFocus = c.focus; c.focus = focus;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce || (from.size === target.size && from.cx === target.cx && from.rot === target.rot) ? 0 : 640;
    const leaving = c.dragBlocks; c.drag = null; c.dragBlocks = [];
    if (!dur) { c.to = target; c.dur = 0; rest(target); show(false); c.alpha.clear(); setSettled(true); return; }

    setSettled(false);
    const items = sceneOf(rotRef.current, prevFocus, focus, c.alpha);
    // Spun away from a stand: its blocks fade out as the camera turns.
    for (const it of leaving) items.push({ ...it, a0: 1, a1: 0 });
    // Zooming into a stand: grey block outlines appear as the camera arrives, so there is never an empty stand.
    if (focus && standGeom(focus)) for (const d of ghostPaths(focus, capRef.current[focus] ?? 300)) {
      items.push({ el: {}, kind: "path", path: new Path2D(d), m: new DOMMatrix(), fill: GHOST_FILL, stroke: "#fff", sw: 2, kScaled: true,
        join: "miter", a0: 0, a1: 1, delay: 0.45 });
    }
    run(from, target, items, dur);
    return () => { cancelAnimationFrame(c.raf); clearTimeout(c.timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // ---- spinner: in the blocks view, drag / swipe / trackpad sideways turns the stadium to the next stand ----
  const avail = (code: string) => { const r = byCode[code]; return !!r && r.available > 0; };
  const order = SEGMENTS.filter((x): x is Stand => x.kind === "stand").map((x) => x.code);
  const neighbour = (dir: 1 | -1) => {  // 1 = the stand on the left of the screen (clockwise), -1 = on the right
    if (!focus) return null;
    const i = order.indexOf(focus);
    for (let n = 1; n < order.length; n++) { const code = order[(i + dir * n + order.length * n) % order.length]; if (avail(code)) return code; }
    return null;
  };
  const left = spin ? neighbour(1) : null, right = spin ? neighbour(-1) : null;
  /** Go to another stand, keeping this stand's blocks so they can fade out while the camera turns. */
  const spinTo = (code: string) => {
    if (rotRef.current && !cam.current.drag) cam.current.dragBlocks = sceneOf(rotRef.current, focus, focus, cam.current.alpha, true).filter((it) => it.block);
    onSelect(code);
  };
  const nb = useRef({ left, right, spinTo }); nb.current = { left, right, spinTo };
  useEffect(() => {
    const box = svgRef.current?.parentElement; if (!box || !spin || !focus) return;
    const c = cam.current;
    const span = () => { const g = standGeom(focus)!; return g.a1 - g.a0; };
    const degPerPx = () => (span() * 1.15) / box.clientWidth;
    let dx = 0;
    const startDrag = () => {
      const from = current(); cancelAnimationFrame(c.raf); clearTimeout(c.timer); c.dur = 0; c.to = from;
      const items = sceneOf(rotRef.current!, focus, focus, c.alpha, true);
      c.drag = items; c.dragBlocks = items.filter((it) => it.block);
      dx = (from.rot - targetRef.current.rot) / -degPerPx();
      paint(items, from, 1); show(true);
    };
    const moveDrag = () => {
      const lim = box.clientWidth * 1.4; const d = Math.max(-lim, Math.min(lim, dx));
      const v = { ...targetRef.current, rot: targetRef.current.rot - d * degPerPx() };
      c.to = v; paint(c.drag!, v, 1);
    };
    const endDrag = (vel: number) => {  // vel in px/ms, positive = towards the right
      const items = c.drag; if (!items) return;
      const goLeft = dx > box.clientWidth * 0.22 || vel > 0.45, goRight = dx < -box.clientWidth * 0.22 || vel < -0.45;
      const next = goLeft ? nb.current.left : goRight ? nb.current.right : null;
      if (next) { nb.current.spinTo(next); return; }  // the zoom effect carries on from where the drag left the camera
      c.drag = null; c.dragBlocks = [];
      run(c.to, targetRef.current, items, 360);  // not far enough: spring back
    };

    // Mouse / touch drag. touch-action: pan-y leaves vertical page scrolling to the browser.
    let p: { id: number; x: number; y: number; on: boolean; hist: [number, number][] } | null = null, justDragged = false;
    const down = (e: PointerEvent) => { if (e.button !== 0) return; p = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, hist: [] }; };
    const move = (e: PointerEvent) => {
      if (!p || e.pointerId !== p.id) return;
      const ddx = e.clientX - p.x, ddy = e.clientY - p.y;
      if (!p.on) { if (Math.abs(ddx) < 7 || Math.abs(ddx) < Math.abs(ddy)) return; p.on = true; try { box.setPointerCapture(e.pointerId); } catch { /* not capturable: still works while over the map */ } box.classList.add("spinning"); startDrag(); p.x = e.clientX - dx; }
      dx = e.clientX - p.x; p.hist.push([performance.now(), e.clientX]); if (p.hist.length > 6) p.hist.shift();
      moveDrag();
    };
    const up = (e: PointerEvent) => {
      if (!p || e.pointerId !== p.id) return;
      const was = p.on, h = p.hist; p = null;
      if (!was) return;
      box.classList.remove("spinning"); justDragged = true; setTimeout(() => { justDragged = false; }, 0);
      const vel = h.length > 1 ? (h[h.length - 1][1] - h[0][1]) / Math.max(1, h[h.length - 1][0] - h[0][0]) : 0;
      endDrag(vel);
    };
    const click = (e: MouseEvent) => { if (justDragged) { e.stopPropagation(); e.preventDefault(); } };
    // Trackpad / shift-wheel sideways scroll: scrolling left shows the stand on the left.
    let wheelT = 0;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (!c.drag) { startDrag(); }
      dx -= e.deltaX; moveDrag();
      clearTimeout(wheelT); wheelT = window.setTimeout(() => endDrag(0), 140);
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.altKey || e.ctrlKey || e.metaKey || (t instanceof Element && t.closest("input, textarea, select, [contenteditable]"))) return;
      if (e.key === "ArrowLeft" && nb.current.left) { e.preventDefault(); nb.current.spinTo(nb.current.left); }
      if (e.key === "ArrowRight" && nb.current.right) { e.preventDefault(); nb.current.spinTo(nb.current.right); }
    };
    box.addEventListener("pointerdown", down); box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
    box.addEventListener("click", click, true); box.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      box.removeEventListener("pointerdown", down); box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", up); box.removeEventListener("pointercancel", up);
      box.removeEventListener("click", click, true); box.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key); clearTimeout(wheelT); box.classList.remove("spinning");
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin, focus]);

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
          <g key={i} data-code={s.code} className={`seg${out ? " out" : ""}${selected === s.code ? " sel" : ""}${isFocus ? " foc" : ""}`}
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
    <div className={`smap-cam${spin ? " can-spin" : ""}`}>
    <canvas ref={canRef} className="smap-canvas" aria-hidden="true" />
    {spin && settled && left && <button type="button" className="spin-pill l" onClick={() => spinTo(left)} aria-label={`Next stand on the left: ${byCode[left]?.stand_name}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg><span>{byCode[left]?.stand_name}</span></button>}
    {spin && settled && right && <button type="button" className="spin-pill r" onClick={() => spinTo(right)} aria-label={`Next stand on the right: ${byCode[right]?.stand_name}`}>
      <span>{byCode[right]?.stand_name}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg></button>}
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

        {focus && fg && settled && (  // grey outlines where the blocks go: shimmer while loading, sit under the real blocks after
          <g className={`blk-ghosts${ready && blocks.length ? " done" : ""}`} aria-hidden="true">
            {ghostPaths(focus, byCode[focus]?.capacity ?? 300).map((d, i) => <path key={i} d={d} style={{ animationDelay: `${(i % 5) * 0.12}s` }} />)}
          </g>)}
        {focus && fg && ready && blocks.map((b) => {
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
        {focus && fg && ready && <g className="blk-labels" aria-hidden="true">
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
