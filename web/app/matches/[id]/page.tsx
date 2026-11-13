import { notFound } from "next/navigation";
import { serverApi } from "@/lib/api";
import type { EventDetail } from "@/lib/types";
import Purchase from "@/components/Purchase";

export const dynamic = "force-dynamic";

export default async function Match({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await serverApi<EventDetail>(`/events/${id}`);
  if (!event) notFound();
  return (
    <main>
      <div className="pagehead"><div className="container">
        <div className="eyebrow">{event.venue.toUpperCase()}, {event.city.toUpperCase()}</div>
        <h1>{event.name} · choose your stand</h1>
      </div></div>
      <Purchase event={event} />
    </main>
  );
}
