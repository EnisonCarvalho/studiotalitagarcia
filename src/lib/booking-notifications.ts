export type BookingNotification = {
  id: string;
  customerName: string;
  serviceName: string;
  startsAt: string;
  read: boolean;
};

export function addBookingNotification(
  current: BookingNotification[],
  booking: { id: string; customer_name: string; service_name: string; starts_at: string },
) {
  if (current.some((item) => item.id === booking.id)) return current;
  const item: BookingNotification = {
    id: booking.id,
    customerName: booking.customer_name,
    serviceName: booking.service_name,
    startsAt: booking.starts_at,
    read: false,
  };
  return [item, ...current].slice(0, 30);
}

export const VAPID_PUBLIC_KEY = "BIi3vNq45CsxcO1csW2fe9coADHVYMmwm0dW-DCkHjtD6YBPe5Sd4lBWRZKMTvFcatAAwRFITtRK-XoKRLIwYbE";
export const PUSH_MAX_AGE_MS = 10 * 60 * 1000;

/** Only fresh, pending bookings made on the site trigger a phone alert. */
export function shouldPushBooking(booking: { status: string; created_at: string }, now = Date.now()) {
  const age = now - new Date(booking.created_at).getTime();
  return booking.status === "pending" && age >= -60_000 && age <= PUSH_MAX_AGE_MS;
}

export function buildBookingPushData(
  booking: { id: string; customer_name: string; service_name: string },
  when: string,
) {
  return {
    title: "Novo agendamento realizado",
    body: `${booking.customer_name}\n${booking.service_name}\n${when}`,
    tag: `booking-${booking.id}`,
    url: `/admin?booking=${booking.id}`,
  };
}
