"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/nav";
import { useAuth } from "@/components/AuthProvider";

function Form() {
  const { login } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const me = await login(email, password);
      router.push(next || (me.role === "gate_operator" ? "/gate" : me.role === "customer" ? "/account/tickets" : "/admin"));
    } catch (x) { setErr((x as Error).message === "Invalid credentials" ? "That email or password isn't right." : (x as Error).message); setBusy(false); }
  }
  return (
    <form className="form" onSubmit={submit}>
      <h1 style={{ fontSize: 26, marginBottom: 18 }}>Sign in</h1>
      {err && <div className="alert err" role="alert">{err}</div>}
      <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="field"><span>Password</span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button className={`btn btn-primary${busy ? " busy" : ""}`} style={{ width: "100%" }} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <p className="small muted" style={{ marginTop: 14 }}>New here? <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create an account</Link></p>
    </form>
  );
}
export default function Page() { return <Suspense><Form /></Suspense>; }
