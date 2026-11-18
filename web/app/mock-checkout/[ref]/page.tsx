"use client";
import { use, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/nav";
import { api } from "@/lib/api";

/** Stand-in for Safepay's hosted checkout while the real provider isn't connected. Dev/test only. */
export default function MockCheckout({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = use(params);
  const router = useRouter();
  const m = useSearchParams().get("m");
  const name = ({ card: "card payment", jazzcash: "JazzCash", easypaisa: "Easypaisa", raast: "Raast QR" } as Record<string, string>)[m ?? ""] ?? "payment";
  const [busy, setBusy] = useState<"" | "paid" | "failed">(""); const [err, setErr] = useState("");
  async function go(status: "paid" | "failed") {
    setBusy(status); setErr("");
    try { const r = await api<{ booking_id: string }>(`/dev/mock-pay/${ref}?status=${status}`, { method: "POST" }); router.push(`/checkout/${r.booking_id}`); }
    catch (e) { setErr((e as Error).message); setBusy(""); }
  }
  return (
    <main className="container" style={{ maxWidth: 460, padding: "40px 20px" }}>
      <div className="card">
        <span className="tag warn">Test mode</span>
        <h1 style={{ fontSize: 22, margin: "10px 0 6px" }}>Test {name} page</h1>
        <p className="muted small">This simulates the payment provider. No real money moves. In production this is replaced by the payment provider's own page.</p>
        {err && <div className="alert err">{err}</div>}
        <button className={`btn btn-primary${busy === "paid" ? " busy" : ""}`} style={{ width: "100%" }} disabled={!!busy} onClick={() => go("paid")}>Simulate successful payment</button>
        <button className={`btn btn-outline${busy === "failed" ? " busy" : ""}`} style={{ width: "100%", marginTop: 8 }} disabled={!!busy} onClick={() => go("failed")}>Simulate failed payment</button>
      </div>
    </main>
  );
}
