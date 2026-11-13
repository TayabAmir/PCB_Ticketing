"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

const NAV: [string, string][] = [["/admin", "Overview"], ["/admin/live", "Live"], ["/admin/matches", "Matches"], ["/admin/gates", "Gates and staff"], ["/admin/pricing", "Stands and pricing"], ["/admin/bookings", "Bookings"], ["/admin/payments", "Payments"], ["/admin/tickets", "Tickets"], ["/admin/refunds", "Refunds"], ["/admin/reports", "Reports"]];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { me, ready } = useAuth();
  const path = usePathname();
  if (!ready) return <main className="container section"><p className="muted">Loading…</p></main>;
  if (!me || (me.role !== "pcb_admin" && me.role !== "sysadmin"))
    return <main className="container section"><h1 style={{ fontSize: 22 }}>Admin</h1><p className="muted">You need an administrator account to view this area.</p><Link className="btn btn-primary" href="/login?next=/admin">Sign in</Link></main>;
  return (
    <div className="adm">
      <aside className="side"><div className="t">PCB Admin</div>
        {NAV.map(([href, label]) => <Link key={href} href={href} className={path === href || (href !== "/admin" && path.startsWith(href + "/")) ? "on" : ""}>{label}</Link>)}
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
