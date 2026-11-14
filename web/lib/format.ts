export const pkr = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" });  // e.g. "7:00 pm"
export type SaleState = { state: "upcoming" | "open" | "closed"; label: string };
export function saleState(opens: string | null, closes: string | null, now = Date.now()): SaleState {
  if (!opens) return { state: "upcoming", label: "Tickets not open yet" };
  if (now < new Date(opens).getTime()) return { state: "upcoming", label: `Tickets open ${fmtDate(opens)}, ${fmtTime(opens)}` };
  if (closes && now > new Date(closes).getTime()) return { state: "closed", label: "Sales closed" };
  return { state: "open", label: "On sale" };
}
export const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

export type MatchStatus = "ongoing" | "upcoming" | "completed";
const dayKey = (d: Date) => Number(d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }).replaceAll("-", ""));
export function matchStatus(days: { starts_at: string }[], now = new Date()): MatchStatus {
  if (!days.length) return "upcoming";
  const ks = days.map((d) => dayKey(new Date(d.starts_at))).sort((a, b) => a - b);
  const today = dayKey(now);
  if (today > ks[ks.length - 1]) return "completed";
  if (today >= ks[0]) return "ongoing";
  return "upcoming";
}
