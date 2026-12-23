export type Role = "customer" | "pcb_admin" | "gate_operator" | "sysadmin";
export interface Me { id: string; email: string; full_name: string; role: Role }
export interface SiteInfo { server_time?: string; org_name: string; site_name: string; venue: string | null; city: string | null; reservation_minutes: number; max_tickets_per_booking: number; demo_mode?: boolean }
export interface EventSummary { id: string; name: string; venue: string; city: string; category: string; home_team: string | null; away_team: string | null; match_format: string | null; match_number: number | null; series: string | null; venue_id: string; requires_cnic: boolean; sale_opens_at: string | null; sale_closes_at: string | null; days: { id: string; starts_at: string }[] }
export interface EventDetail { id: string; name: string; category: string; home_team: string | null; away_team: string | null; match_format: string | null; match_number: number | null; series: string | null; venue: string; city: string; requires_cnic: boolean; sale_opens_at: string | null; sale_closes_at: string | null; days: { id: string; starts_at: string }[] }
export interface Availability { inventory_id: string; enclosure_id: string; category: string; stand_code: string; stand_name: string; stand_category: string; gate_number: number | null; price_pkr: number; capacity: number; available: number }
export interface SeatMap { inventory_id: string; stand_code: string; stand_name: string; price_pkr: number; available: number; tiers: number; cols: number; blocks: { code: string; tier: number; col: number; rows: { label: string; seats: number }[]; taken: string[] }[] }
export interface Booking { id: string; status: string; total_pkr: number; expires_at: string; seats?: string[]; items: { inventory_id: string; quantity: number; unit_price_pkr: number; enclosure?: string }[]; event?: { name: string; home_team: string | null; away_team: string | null; category: string; starts_at: string; venue: string } }
export interface PayMethod { code: string; label: string; hint: string; field: "card" | "mobile" | "qr" }
export interface Ticket { id: string; status: string; booking_id: string; event: string; match_category: string; home_team: string | null; away_team: string | null; venue: string; starts_at: string; enclosure: string; seat: string | null; seat_label: string; category: string; gate_number: number | null; qr_token: string; holder_name: string; cnic: string | null; requires_cnic: boolean }

export interface MapStand { kind: "stand"; code: string; name: string; cat: string; a0: number; a1: number; gate: number | null; thin: boolean }
export interface MapStrip { kind: "strip"; name: string; a0: number; a1: number; gate: number }
export interface VenueMap {
  slug: string;
  categories: Record<string, { color: string; label: string }>;
  segments: (MapStand | MapStrip)[];
  annotations: { name: string; a0: number; a1: number; band: "gallery" | "outer" }[];
}
