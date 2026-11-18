import { Busy, Sk } from "@/components/Skeleton";

/** Shown while the home page fetches the fixtures. */
export default function Loading() {
  return (
    <main aria-busy="true">
      <Busy label="Loading fixtures" />
      <section className="hero"><div className="container">
        <Sk w={180} h={12} style={{ opacity: 0.25 }} /><Sk w="min(420px, 80%)" h={34} style={{ opacity: 0.25, margin: "12px 0" }} /><Sk w="min(560px, 90%)" h={14} style={{ opacity: 0.25 }} />
      </div></section>
      <section className="section"><div className="container">
        <Sk w={140} h={26} style={{ marginBottom: 18 }} />
        <div className="fx-list">{[0, 1, 2].map((i) => <SkFixture key={i} />)}</div>
      </div></section>
    </main>
  );
}

export function SkFixture() {
  return (
    <div className="fx-card" aria-hidden="true">
      <div className="fx-top" style={{ display: "grid", justifyItems: "center", gap: 14 }}>
        <Sk w={200} h={14} />
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}><Sk w={130} h={22} /><Sk w={44} h={44} r={22} /><Sk w={86} h={26} r={4} /><Sk w={44} h={44} r={22} /><Sk w={130} h={22} /></div>
        <Sk w={150} h={12} />
      </div>
      <div className="fx-bottom"><div className="fx-info" style={{ display: "grid", justifyItems: "center", gap: 8 }}><Sk w={260} h={12} /><Sk w={180} h={12} /></div><Sk w={120} h={40} r={8} style={{ gridColumn: 3, justifySelf: "end" }} /></div>
    </div>
  );
}
