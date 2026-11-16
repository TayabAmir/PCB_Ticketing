"use client";
import { useEffect, useState } from "react";
import { apiBlob } from "@/lib/api";
import { Matchup } from "./Flag";
import { fmtDate, fmtTime } from "@/lib/format";
import type { Ticket } from "@/lib/types";

function Qr({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url = ""; let live = true;
    apiBlob(`/tickets/${id}/qr.png`).then((b) => { if (live) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [id]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="Ticket QR code" width={170} height={170} /> : <div style={{ width: 170, height: 170, background: "var(--g25)", margin: "0 auto" }} />;
}

export default function TicketStub({ t, index, total }: { t: Ticket; index: number; total: number }) {
  const void_ = t.status === "void";
  return (
    <div className={`stub${void_ ? " void" : ""}`}>
      <div className="hdr"><div className="e">{t.venue.toUpperCase()}</div><div className="n"><Matchup category={t.match_category} home={t.home_team} away={t.away_team} title={t.event} size={20} /></div>{t.home_team && t.event.includes(" · ") && <div className="small" style={{ opacity: 0.9 }}>{t.event.split(" · ").slice(1).join(" · ")}</div>}<div className="small" style={{ opacity: 0.9 }}>{fmtDate(t.starts_at)} · {fmtTime(t.starts_at)}</div></div>
      <div className="g2">
        <div><small>STAND</small><b>{t.enclosure}</b></div><div><small>ENCLOSURE</small><b>{t.category}</b></div>
        <div><small>GATE</small><b>{t.gate_number ? `Gate ${t.gate_number}` : "Main Pavilion"}</b></div><div><small>TICKET</small><b>{index} of {total}</b></div>
        {t.seat && <div className="seatbar">{t.seat.split("-").map((v, i) => <div key={i}><small>{["BLOCK", "ROW", "SEAT"][i]}</small><b>{v}</b></div>)}</div>}
      </div>
      <div className="id">
        {t.requires_cnic ? <>
          <small className="muted" style={{ fontSize: 11 }}>TICKET HOLDER</small>
          <div style={{ fontWeight: 600 }}>{t.holder_name}</div>
          <div className="small"><span className="muted">CNIC </span><b>{t.cnic}</b></div>
          <div className="small" style={{ color: "var(--g700)", marginTop: 4 }}>Bring this CNIC. It is checked at the gate.</div>
        </> : <><small className="muted" style={{ fontSize: 11 }}>BOOKED BY</small><div style={{ fontWeight: 600 }}>{t.holder_name}</div></>}
      </div>
      <div className="tear">
        {void_ ? <div className="tag bad">Cancelled</div> : t.status === "redeemed" ? <div className="tag gray">Already used</div> : <Qr id={t.id} />}
        <div className="small muted" style={{ marginTop: 6 }}>{t.id.slice(0, 8).toUpperCase()}</div>
      </div>
    </div>
  );
}
