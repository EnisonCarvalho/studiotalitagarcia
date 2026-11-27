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
