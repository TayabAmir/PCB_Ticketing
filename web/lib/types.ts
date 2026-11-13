export type Role = "customer" | "pcb_admin" | "gate_operator" | "sysadmin";
export interface Me { id: string; email: string; full_name: string; role: Role }
export interface EventSummary { id: string; name: string; venue_id: string; requires_cnic: boolean; sale_opens_at: string | null; sale_closes_at: string | null; days: { id: string; starts_at: string }[] }
export interface EventDetail { id: string; name: string; venue: string; city: string; requires_cnic: boolean; sale_opens_at: string | null; sale_closes_at: string | null; days: { id: string; starts_at: string }[] }
export interface Availability { inventory_id: string; enclosure_id: string; category: string; stand_code: string; stand_name: string; stand_category: string; gate_number: number | null; price_pkr: number; capacity: number; available: number }
export interface Booking { id: string; status: string; total_pkr: number; expires_at: string; items: { inventory_id: string; quantity: number; unit_price_pkr: number }[] }
export interface Ticket { id: string; status: string; booking_id: string; event: string; venue: string; starts_at: string; enclosure: string; category: string; gate_number: number | null; qr_token: string; holder_name: string; cnic: string | null; requires_cnic: boolean }
