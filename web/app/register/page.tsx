"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/nav";
import { useAuth } from "@/components/AuthProvider";

function Form() {
  const { register } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [f, setF] = useState({ full_name: "", email: "", password: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await register(f); router.push(next || "/account/tickets"); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <form className="form" onSubmit={submit}>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>Create your account</h1>
      {err && <div className="alert err" role="alert">{err}</div>}
      <label className="field"><span>Full name</span><input className="input" required autoComplete="name" value={f.full_name} onChange={set("full_name")} /></label>
      <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={f.email} onChange={set("email")} /></label>
      <label className="field"><span>Password (at least 8 characters)</span><input className="input" type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={set("password")} /></label>
      <button className={`btn btn-primary${busy ? " busy" : ""}`} style={{ width: "100%" }} disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      <p className="small muted" style={{ marginTop: 14 }}>Already registered? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign in</Link></p>
    </form>
  );
}
export default function Page() { return <Suspense><Form /></Suspense>; }
