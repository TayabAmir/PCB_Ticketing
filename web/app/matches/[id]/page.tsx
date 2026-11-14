import { notFound } from "next/navigation";
import { serverApi } from "@/lib/api";
import type { EventDetail } from "@/lib/types";
import { Matchup } from "@/components/Flag";
import { formatLabel, ordinal } from "@/lib/teams";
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
        <h1><Matchup category={event.category} home={event.home_team} away={event.away_team} title={event.name} size={30} /></h1>
        <div className="muted" style={{ marginTop: 6 }}>{[event.match_number ? ordinal(event.match_number) : "", formatLabel(event.match_format)].filter(Boolean).join(" ")}{event.series ? ` · ${event.series}` : ""} · choose your stand</div>
      </div></div>
      <Purchase event={event} />
    </main>
  );
}
