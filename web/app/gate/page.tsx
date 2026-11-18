"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import { fmtTime } from "@/lib/format";
import { Busy, Sk } from "@/components/Skeleton";

interface GateInfo { gate_id: string; gate: string; gate_number: number | null; event: string; event_day_id: string; requires_cnic: boolean; entered: number }
interface ScanResult { result: "admitted" | "duplicate" | "invalid" | "wrong_day" | "void"; message?: string; holder_name?: string | null; seat_label?: string | null; cnic?: string | null; first_entry_at?: string | null; first_gate_id?: string | null }

const LOOK: Record<ScanResult["result"], { bg: string; icon: string; title: string; sub: string }> = {
  admitted: { bg: "#1e7a3c", icon: "✓", title: "ADMIT", sub: "" },
  duplicate: { bg: "#b3261e", icon: "✕", title: "DO NOT ADMIT", sub: "Ticket already used" },
  invalid: { bg: "#b3261e", icon: "✕", title: "DO NOT ADMIT", sub: "Not a valid PCB ticket" },
  wrong_day: { bg: "#a35a00", icon: "!", title: "DO NOT ADMIT", sub: "Ticket is for a different match day" },
  void: { bg: "#b3261e", icon: "✕", title: "DO NOT ADMIT", sub: "Ticket was cancelled or refunded" },
};

export default function Gate() {
  const { me, ready, logout } = useAuth();
  const [info, setInfo] = useState<GateInfo | null>(null);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [camErr, setCamErr] = useState("");
  const [manual, setManual] = useState(""); const [showManual, setShowManual] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const busy = useRef(false); const last = useRef({ token: "", at: 0 });

  useEffect(() => {
    if (!me || me.role !== "gate_operator") return;
    api<GateInfo>("/gate/me").then(setInfo).catch((e) => setErr(e.message));
    const t = setInterval(() => { api("/gate/ping", { method: "POST", quiet: true }).catch(() => {}); }, 20000);
    return () => clearInterval(t);
  }, [me]);

  const submit = useCallback(async (token: string) => {
    if (busy.current) return;
    if (token === last.current.token && Date.now() - last.current.at < 4000) return;
    busy.current = true; last.current = { token, at: Date.now() };
    try {
      const r = await api<ScanResult>("/gate/scan", { method: "POST", json: { token } });
      setResult(r);
      if (r.result === "admitted") setInfo((i) => (i ? { ...i, entered: i.entered + 1 } : i));
      navigator.vibrate?.(r.result === "admitted" ? 80 : [120, 60, 120]);
    } catch (e) { setErr((e as Error).message); busy.current = false; }
  }, []);

  function next() { setResult(null); setManual(""); busy.current = false; }

  useEffect(() => {
    if (!info || result) return;
    let stream: MediaStream | null = null; let raf = 0; let stopped = false;
    const canvas = document.createElement("canvas"); const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Detector = (window as any).BarcodeDetector; const det = Detector ? new Detector({ formats: ["qr_code"] }) : null;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const v = videoRef.current; if (!v) return;
        v.srcObject = stream; await v.play(); setCamErr("");
        let lastTick = 0;
        const loop = async (ts: number) => {
          if (stopped) return;
          raf = requestAnimationFrame(loop);
          if (ts - lastTick < 160 || busy.current || v.readyState < 2) return;
          lastTick = ts;
          try {
            if (det) { const codes = await det.detect(v); if (codes[0]?.rawValue) void submit(codes[0].rawValue); }
            else if (ctx) {
              canvas.width = v.videoWidth; canvas.height = v.videoHeight; ctx.drawImage(v, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const q = jsQR(img.data, img.width, img.height); if (q?.data) void submit(q.data);
            }
          } catch { /* frame decode failed, keep going */ }
        };
        raf = requestAnimationFrame(loop);
      } catch { setCamErr("Camera unavailable. Allow camera access (this page needs HTTPS), or enter the code manually."); setShowManual(true); }
    }
    void start();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [info, result, submit]);

  if (!ready) return <GateSkeleton />;
  if (!me || me.role !== "gate_operator") return <main className="container section"><h1 style={{ fontSize: 22 }}>Gate scanner</h1><p className="muted">Sign in with a gate operator account to use the scanner.</p><a className="btn btn-primary" href="/login?next=/gate">Sign in</a></main>;
  if (err && !info) return <main className="container section"><div className="alert err">{err}</div></main>;
  if (!info) return <GateSkeleton />;

  const bar = <div className="bar2"><span>{info.gate} · {info.event}</span><span>Entered {info.entered.toLocaleString()}{!result && <button onClick={logout} style={{ marginLeft: 12, background: "transparent", border: "1px solid #fff", color: "#fff", borderRadius: 6, padding: "2px 8px", fontSize: 12 }}>Sign out</button>}</span></div>;
  if (result) {
    const L = LOOK[result.result];
    return (
      <div className="scan" role="alert" aria-live="assertive">
        {bar}
        <div className="result" style={{ background: L.bg }}>
          <div className="chk" style={{ color: L.bg }}>{L.icon}</div>
          <div className="big">{L.title}</div>
          {L.sub && <div style={{ fontSize: 18, marginTop: 8 }}>{L.sub}</div>}
          {result.result === "duplicate" && result.first_entry_at && <div style={{ marginTop: 4, opacity: 0.9 }}>First entry {fmtTime(result.first_entry_at)}</div>}
          {result.holder_name && <div className="name">{result.holder_name}</div>}
          {result.seat_label && <div style={{ fontSize: 16, marginTop: 6, opacity: 0.95 }}>{result.seat_label}</div>}
          {result.cnic && <div className="cnic">{result.cnic}</div>}
        </div>
        <div className="next"><button className="btn btn-primary" style={{ width: "100%", padding: 16, fontSize: 16 }} autoFocus onClick={next}>Scan next</button></div>
      </div>
    );
  }
  return (
    <div className="scan">
      {bar}
      <div className="vfw"><video ref={videoRef} muted playsInline aria-label="Camera view" /><div className="vf" /></div>
      <div style={{ background: "#fff", padding: 12 }}>
        {camErr && <div className="alert err" style={{ marginBottom: 8 }}>{camErr}</div>}
        {err && <div className="alert err" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
        <div className="small muted" style={{ textAlign: "center" }}>Point the camera at the ticket QR code</div>
        <button className="btn btn-outline btn-sm" style={{ width: "100%", marginTop: 8 }} onClick={() => setShowManual((s) => !s)}>Enter code manually</button>
        {showManual && <form style={{ display: "flex", gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { busy.current = false; last.current = { token: "", at: 0 }; void submit(manual.trim()); } }}>
          <input className="input" aria-label="Ticket code" placeholder="Paste ticket code" value={manual} onChange={(e) => setManual(e.target.value)} />
          <button className="btn btn-primary">Check</button></form>}
      </div>
    </div>
  );
}

/** Placeholder for the scanner screen while sign-in and the gate details load. */
function GateSkeleton() {
  return (
    <main className="container section" aria-busy="true" style={{ maxWidth: 520 }}><Busy label="Loading gate" />
      <Sk h={40} r={8} /><Sk h="auto" r={16} style={{ aspectRatio: "1", margin: "16px 0" }} /><Sk w="60%" h={14} style={{ margin: "0 auto" }} />
    </main>);
}
