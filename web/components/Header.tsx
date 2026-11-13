"use client";
import Link from "next/link";
import { useAuth } from "./AuthProvider";

export default function Header() {
  const { me, ready, logout } = useAuth();
  return (
    <header className="topbar">
      <div className="container">
        <Link href="/" className="brand"><span className="logo">PCB</span><span className="brand-long">Pakistan Cricket Tickets</span><span className="brand-short">PCB Tickets</span></Link>
        <nav className="nav" aria-label="Main">
          <Link href="/#fixtures" className="hide-sm">Fixtures</Link>
          {me && <Link href="/account/tickets">My tickets</Link>}
          {me && (me.role === "pcb_admin" || me.role === "sysadmin") && <Link href="/admin">Admin</Link>}
          {me && me.role === "gate_operator" && <Link href="/gate">Scanner</Link>}
          {ready && (me
            ? <button className="btn-line" onClick={logout}>Sign out</button>
            : <Link href="/login" className="btn-line">Sign in</Link>)}
        </nav>
      </div>
    </header>
  );
}
