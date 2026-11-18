import type { CSSProperties } from "react";

/** Grey shimmering placeholders shaped like the content that is about to load. */
export const Sk = ({ w = "100%", h = 14, r = 6, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) =>
  <span className="sk" style={{ width: w, height: h, borderRadius: r, ...style }} />;

const W = ["72%", "48%", "60%", "40%", "66%", "54%"];
/** Table body rows for a table that is still loading. */
export function SkRows({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return <>{Array.from({ length: rows }, (_, i) => <tr key={i} className="sk-row" aria-hidden="true">
    {Array.from({ length: cols }, (_, j) => <td key={j}><Sk w={W[(i + j) % W.length]} h={12} /></td>)}</tr>)}</>;
}

/** A row of KPI cards. */
export function SkKpis({ n = 4 }: { n?: number }) {
  return <div className="kpis" aria-hidden="true">{Array.from({ length: n }, (_, i) =>
    <div key={i} className="kpi"><Sk w="55%" h={10} /><Sk w="70%" h={24} style={{ margin: "10px 0 8px" }} /><Sk w="45%" h={10} /></div>)}</div>;
}

/** A few lines of text. */
export function SkLines({ n = 3 }: { n?: number }) {
  return <div className="sk-lines" aria-hidden="true">{Array.from({ length: n }, (_, i) => <Sk key={i} w={W[i % W.length]} />)}</div>;
}

/** Screen-reader note shown with skeletons. */
export const Busy = ({ label }: { label: string }) => <span className="sr-only" role="status">{label}</span>;
