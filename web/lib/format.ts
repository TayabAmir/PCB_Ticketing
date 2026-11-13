export const pkr = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
export type SaleState = { state: "upcoming" | "open" | "closed"; label: string };
export function saleState(opens: string | null, closes: string | null, now = Date.now()): SaleState {
  if (opens && now < new Date(opens).getTime()) return { state: "upcoming", label: `Tickets open ${fmtDate(opens)}, ${fmtTime(opens)}` };
  if (closes && now > new Date(closes).getTime()) return { state: "closed", label: "Sales closed" };
  return { state: "open", label: "On sale" };
}
export const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;
