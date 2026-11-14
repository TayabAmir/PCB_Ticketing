import { serverApi } from "@/lib/api";
import type { EventSummary } from "@/lib/types";
import Fixtures from "@/components/Fixtures";

export const dynamic = "force-dynamic";

const STEPS = [
  { n: "1", t: "Choose a match", d: "Browse men's and women's fixtures at Gaddafi Stadium." },
  { n: "2", t: "Pick your stand", d: "Select a stand on the stadium map and pay securely online." },
  { n: "3", t: "Enter with your QR", d: "Show your digital ticket at the gate. Each ticket works once." },
];

export default async function Home() {
  const events = (await serverApi<EventSummary[]>("/events")) ?? [];
  return (
    <main>
      <section className="hero">
        <div className="container">
          <div className="eyebrow">PAKISTAN CRICKET BOARD</div>
          <h1>Official match tickets</h1>
          <div className="meta" style={{ maxWidth: 640 }}>The only official way to buy tickets for international cricket at Gaddafi Stadium, Lahore. Safe payment, verified tickets, faster entry.</div>
          <ol className="steps">
            {STEPS.map((s) => <li key={s.n}><span className="num">{s.n}</span><div><b>{s.t}</b><div className="small">{s.d}</div></div></li>)}
          </ol>
        </div>
      </section>
      <Fixtures events={events} />
    </main>
  );
}
