import { serverApi } from "@/lib/api";
import type { EventSummary, SiteInfo } from "@/lib/types";
import Fixtures from "@/components/Fixtures";

export const dynamic = "force-dynamic";

const steps = (venue: string) => [
  { n: "1", t: "Choose a match", d: `Browse men's and women's fixtures${venue ? ` at ${venue}` : ""}.` },
  { n: "2", t: "Pick your stand", d: "Select a stand on the stadium map and pay securely online." },
  { n: "3", t: "Enter with your QR", d: "Show your digital ticket at the gate. Each ticket works once." },
];

export default async function Home() {
  const events = (await serverApi<EventSummary[]>("/events")) ?? [];
  const site = await serverApi<SiteInfo>("/site");
  const place = site?.venue ? `${site.venue}${site.city ? `, ${site.city}` : ""}` : "";
  return (
    <main>
      <section className="hero">
        <div className="container">
          <div className="eyebrow">{(site?.org_name ?? "Pakistan Cricket Board").toUpperCase()}</div>
          <h1>Official match tickets</h1>
          <div className="meta" style={{ maxWidth: 640 }}>The only official way to buy tickets for international cricket{place ? ` at ${place}` : ""}. Safe payment, verified tickets, faster entry.</div>
          <ol className="steps">
            {steps(site?.venue ?? "").map((s) => <li key={s.n}><span className="num">{s.n}</span><div><b>{s.t}</b><div className="small">{s.d}</div></div></li>)}
          </ol>
        </div>
      </section>
      <Fixtures events={events} />
    </main>
  );
}
