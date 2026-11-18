"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/nav";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";

const initials = (name: string, email: string) =>
  (name.trim() ? name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") : email[0]).toUpperCase();
const ROLE: Record<string, string> = { customer: "Fan account", pcb_admin: "PCB admin", sysadmin: "System admin", gate_operator: "Gate staff" };

function AccountMenu() {
  const { me, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!me) return null;
  const admin = me.role === "pcb_admin" || me.role === "sysadmin";
  const go = (href: string) => { setOpen(false); router.push(href); };
  return (
    <div className="acct" ref={ref}>
      <button type="button" className="acct-btn" aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${me.full_name || me.email}`} onClick={() => setOpen((o) => !o)}>
        <span className="avatar" aria-hidden="true">{initials(me.full_name, me.email)}</span>
        <span className="acct-name hide-sm">{me.full_name.split(" ")[0] || me.email}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="acct-pop" role="menu">
          <div className="acct-head"><b>{me.full_name || "Account"}</b><span>{me.email}</span><i>{ROLE[me.role] ?? me.role}</i></div>
          <button role="menuitem" onClick={() => go("/account/tickets")}>My tickets</button>
          {admin && <button role="menuitem" onClick={() => go("/admin")}>Admin dashboard</button>}
          {me.role === "gate_operator" && <button role="menuitem" onClick={() => go("/gate")}>Gate scanner</button>}
          <hr />
          <button role="menuitem" className="danger" onClick={() => { setOpen(false); logout(); router.push("/"); }}>Sign out</button>
        </div>)}
    </div>
  );
}

export default function Header() {
  const { me, ready } = useAuth();
  const path = usePathname();
  const admin = me && (me.role === "pcb_admin" || me.role === "sysadmin");
  const links: [string, string, boolean][] = [
    ["/", "Fixtures", path === "/" || path.startsWith("/matches")],
    ...(me ? [["/account/tickets", "My tickets", path.startsWith("/account")] as [string, string, boolean]] : []),
    ...(admin ? [["/admin", "Admin", path.startsWith("/admin")] as [string, string, boolean]] : []),
    ...(me?.role === "gate_operator" ? [["/gate", "Scanner", path.startsWith("/gate")] as [string, string, boolean]] : []),
  ];
  return (
    <header className="topbar">
      <div className="container topbar-in">
        <Link href="/" className="brand" aria-label="Pakistan Cricket tickets, home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logo" src="/pcb-logo.svg" alt="" width={40} height={40} />
          <span className="brand-txt"><b>Pakistan Cricket</b><small>Gaddafi Stadium tickets</small></span>
        </Link>
        <nav className="nav" aria-label="Main">
          {links.map(([href, label, on]) => <Link key={href} href={href} className={`nav-link${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>{label}</Link>)}
          {ready && (me ? <AccountMenu /> : <Link href="/login" className="btn btn-white btn-sm">Sign in</Link>)}
        </nav>
      </div>
    </header>
  );
}
