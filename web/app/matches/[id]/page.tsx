import { notFound } from "next/navigation";
import { serverApi } from "@/lib/api";
import type { EventDetail, SiteInfo, VenueMap } from "@/lib/types";
import { Matchup } from "@/components/Flag";
import { formatLabel, ordinal } from "@/lib/teams";
import Purchase from "@/components/Purchase";

export const dynamic = "force-dynamic";

export default async function Match({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [event, map] = await Promise.all([serverApi<EventDetail>(`/events/${id}`), serverApi<VenueMap>(`/events/${id}/venue-map`)]);
  const site = (await serverApi<SiteInfo>("/site")) ?? { org_name: "", site_name: "", venue: null, city: null, reservation_minutes: 10, max_tickets_per_booking: 6 };
  if (!event) notFound();
  return (
    <main>
      <div className="pagehead"><div className="container">
        <div className="eyebrow">{event.venue.toUpperCase()}, {event.city.toUpperCase()}</div>
        <h1><Matchup category={event.category} home={event.home_team} away={event.away_team} title={event.name} size={30} /></h1>
        <div style={{ marginTop: 6, color: "rgba(255,255,255,.85)" }}>{[event.match_number ? ordinal(event.match_number) : "", formatLabel(event.match_format)].filter(Boolean).join(" ")}{event.series ? ` · ${event.series}` : ""}</div>
      </div></div>
      <Purchase key={id} map={map} event={event} site={site} />
    </main>
  );
}
