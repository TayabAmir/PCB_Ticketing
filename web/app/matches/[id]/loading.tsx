import { Busy, Sk, SkLines } from "@/components/Skeleton";

/** Shown while a match page loads: header, stadium map and order panel. */
export default function Loading() {
  return (
    <main aria-busy="true">
      <Busy label="Loading match" />
      <div className="pagehead"><div className="container">
        <Sk w={220} h={12} style={{ opacity: 0.25 }} /><Sk w="min(460px, 85%)" h={32} style={{ opacity: 0.25, margin: "10px 0" }} /><Sk w={260} h={12} style={{ opacity: 0.25 }} />
      </div></div>
      <div className="container buy">
        <div className="buy-grid">
          <section className="card" aria-hidden="true">
            <Sk w={180} h={20} /><Sk w={280} h={12} style={{ margin: "10px 0 18px" }} />
            <Sk w="min(100%, 560px)" h="auto" r={999} style={{ aspectRatio: "1", margin: "0 auto" }} />
          </section>
          <aside className="card" aria-hidden="true"><Sk w={140} h={18} style={{ marginBottom: 16 }} /><SkLines n={4} /><Sk h={44} r={8} style={{ marginTop: 20 }} /></aside>
        </div>
      </div>
    </main>
  );
}
