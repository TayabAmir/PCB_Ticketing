"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export interface SeatBlock { code: string; tier: number; col: number; rows: { label: string; seats: number }[]; taken: string[] }

const PITCH = 26, ROW_GAP = 28, R_FRONT = 4000, PAD = 30, R = 10;

/** Seats of one block in curved rows facing the pitch (row A at the front). Click a seat to pick it, click again
 * to remove it. When the block is bigger than the box it scrolls in every direction: drag with the mouse, swipe on
 * a phone, or use the scroll wheel / trackpad. */
export default function SeatPicker({ block, selected, onToggle, color }: {
  block: SeatBlock; selected: string[]; onToggle: (seatId: string) => void; color: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const taken = useMemo(() => new Set(block.taken), [block.taken]);
  const mine = useMemo(() => new Set(selected), [selected]);

  // Seat positions in px at zoom 1. Rows are arcs around a centre far above the block, so the ends curve toward the pitch.
  const geo = useMemo(() => {
    const seats: { id: string; row: string; n: number; x: number; y: number }[] = [];
    const labels: { row: string; l: [number, number]; r: [number, number] }[] = [];
    block.rows.forEach((row, i) => {
      const rad = R_FRONT + i * ROW_GAP, step = PITCH / rad;
      const at = (j: number): [number, number] => { const t = (j - (row.seats - 1) / 2) * step; return [rad * Math.sin(t), rad * Math.cos(t) - R_FRONT]; };
      for (let j = 0; j < row.seats; j++) { const [x, y] = at(j); seats.push({ id: `${block.code}-${row.label}-${j + 1}`, row: row.label, n: j + 1, x, y }); }
      labels.push({ row: row.label, l: at(-1.2), r: at(row.seats + 0.2) });
    });
    const xs = labels.flatMap((l) => [l.l[0], l.r[0]]), ys = seats.map((s) => s.y).concat(labels.flatMap((l) => [l.l[1], l.r[1]]));
    const x0 = Math.min(...xs) - PAD, x1 = Math.max(...xs) + PAD, y0 = Math.min(...ys) - PAD, y1 = Math.max(...ys) + PAD;
    return { seats, labels, x0, y0, w: x1 - x0, h: y1 - y0 };
  }, [block]);

  // Start zoomed so the whole block fits across, but never so small that seats are hard to tap.
  useLayoutEffect(() => {
    const w = box.current?.clientWidth ?? 600;
    setZoom(Math.min(1.15, Math.max(0.9, (w - 8) / geo.w)));
  }, [geo.w, block.code]);
  // Keep the middle of the view in place when zooming, and start centred.
  const prevZoom = useRef(zoom);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const k = zoom / prevZoom.current; prevZoom.current = zoom;
    const cx = el.scrollLeft + el.clientWidth / 2, cy = el.scrollTop + el.clientHeight / 2;
    el.scrollLeft = cx * k - el.clientWidth / 2; el.scrollTop = cy * k - el.clientHeight / 2;
  }, [zoom]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; el.scrollTop = 0;
  }, [block.code]);

  // Drag to pan with a mouse; a short drag doesn't count as a click on a seat.
  const drag = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = box.current!; drag.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true; box.current!.classList.add("dragging");
    box.current!.scrollLeft = d.sl - dx; box.current!.scrollTop = d.st - dy;
  };
  const onUp = () => { setTimeout(() => { drag.current = null; }, 0); box.current?.classList.remove("dragging"); };
  const toggle = (id: string) => { if (drag.current?.moved) return; onToggle(id); };

  const W = geo.w * zoom, H = geo.h * zoom;
  return (
    <div className="seatpick">
      <div className="sp-pitch" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m6 15 6-6 6 6" /></svg>Pitch this way</div>
      <div ref={box} className="sp-scroll" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
        <div className="sp-canvas">
          <div className="sp-inner" style={{ width: W, height: H }}>
          <div className="sp-rowlabels" aria-hidden="true">
            {geo.labels.map((l) => <span key={l.row} style={{ top: (l.l[1] - geo.y0) * zoom }}>{l.row}</span>)}
          </div>
          <svg width={W} height={H} viewBox={`${geo.x0} ${geo.y0} ${geo.w} ${geo.h}`} role="group" aria-label={`Block ${block.code} seats`}>
            {geo.labels.map((l) => <g key={l.row} className="sp-row">
              <text x={l.r[0]} y={l.r[1]} textAnchor="middle" dominantBaseline="central">{l.row}</text></g>)}
            {geo.seats.map((s) => {
              const isTaken = taken.has(`${s.row}-${s.n}`), on = mine.has(s.id);
              return (
                <g key={s.id} className={`seat${isTaken ? " taken" : ""}${on ? " on" : ""}`} transform={`translate(${s.x} ${s.y})`}
                  role="checkbox" aria-checked={on} aria-disabled={isTaken} aria-label={`Row ${s.row}, seat ${s.n}${isTaken ? ", taken" : ""}`}
                  tabIndex={isTaken ? -1 : 0} onClick={() => !isTaken && toggle(s.id)}
                  onKeyDown={(e) => { if (!isTaken && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onToggle(s.id); } }}>
                  <title>{`Row ${s.row}, seat ${s.n}${isTaken ? " (taken)" : ""}`}</title>
                  <circle r={R} style={on ? undefined : isTaken ? undefined : { stroke: color }} />
                  {!isTaken && <text textAnchor="middle" dominantBaseline="central">{s.n}</text>}
                </g>);
            })}
          </svg>
          </div>
        </div>
      </div>
      <div className="sp-tools">
        <div className="sp-legend">
          <span><i className="free" style={{ borderColor: color }} />Free</span>
          <span><i className="on" />Your pick</span>
          <span><i className="taken" />Taken</span>
        </div>
        <div className="sp-zoom" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.2).toFixed(2)))} disabled={zoom <= 0.5}>−</button>
          <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.2).toFixed(2)))} disabled={zoom >= 1.8}>+</button>
        </div>
      </div>
    </div>
  );
}
