"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { Busy, Sk, SkKpis } from "@/components/Skeleton";

const P: Record<string, string> = {
  overview: "M4 13h6V4H4zm10 7h6v-9h-6zM4 20h6v-4H4zm10-11h6V4h-6z",
  live: "M3 12h4l3-8 4 16 3-8h4",
  matches: "M8 3v3m8-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  gates: "M4 21V9l8-5 8 5v12M9 21v-6h6v6",
  bookings: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  payments: "M3 7h18v12H3zM3 11h18M7 15h3",
  tickets: "M4 8a2 2 0 0 0 0 4v4h16v-4a2 2 0 0 1 0-4V4H4zM14 4v12",
  refunds: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
};
const NAV: [string, string, string][] = [["/admin", "Overview", "overview"], ["/admin/live", "Live", "live"], ["/admin/matches", "Matches", "matches"], ["/admin/gates", "Gates and staff", "gates"], ["/admin/bookings", "Bookings", "bookings"], ["/admin/payments", "Payments", "payments"], ["/admin/tickets", "Tickets", "tickets"], ["/admin/refunds", "Refunds", "refunds"]];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { me, ready } = useAuth();
  const path = usePathname();
  if (!ready) return (
    <div className="adm" aria-busy="true"><Busy label="Loading admin" />
      <aside className="side" aria-hidden="true"><Sk w={80} h={10} style={{ margin: "6px 10px 16px" }} />{NAV.map(([h]) => <Sk key={h} w="78%" h={14} style={{ margin: "0 10px 21px" }} />)}</aside>
      <div className="main"><Sk w={200} h={28} style={{ marginBottom: 22 }} /><SkKpis /><Sk h={260} r={12} /></div>
    </div>);
  if (!me || (me.role !== "pcb_admin" && me.role !== "sysadmin"))
    return <main className="container section"><h1 style={{ fontSize: 22 }}>Admin</h1><p className="muted">You need an administrator account to view this area.</p><Link className="btn btn-primary" href="/login?next=/admin">Sign in</Link></main>;
  return (
    <div className="adm">
      <aside className="side" aria-label="Admin"><div className="t">PCB admin</div>
        {NAV.map(([href, label, icon]) => { const on = path === href || (href !== "/admin" && path.startsWith(href + "/"));
          return <Link key={href} href={href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[icon]} /></svg>{label}</Link>; })}
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
