export type ClientSummary = {
  id: string;
  name: string;
  attendance_count: number;
  paid_cents: number;
  last_attendance: string | null;
  bookings?: { id: string; service_name: string; starts_at: string; status: string }[];
  services: { name: string; quantity: number }[];
};
export type ClientsPage = { rows: ClientSummary[]; total: number };
export type ClientOption = { id: string; name: string; phone: string; email: string };
export type ClientOptionsPage = { rows: ClientOption[]; total: number };
export function clientOptions(sort = 'last', page = 1) {
  return { sort: ['count', 'paid', 'last'].includes(sort) ? sort : 'last', offset: (Math.max(1, Math.floor(Number.isFinite(page) ? page : 1)) - 1) * 50 };
}