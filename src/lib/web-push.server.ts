import { buildPushPayload } from "@block65/webcrypto-web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { fmtDateTime } from "@/lib/booking-rules";
import { VAPID_PUBLIC_KEY, buildBookingPushData, shouldPushBooking } from "@/lib/booking-notifications";

export async function sendNewBookingPush(bookingId: string) {
  const privateKey = process.env["VAPID_PRIVATE_KEY"];
  if (!privateKey) return { sent: 0, reason: "not_configured" };

  const { data: booking } = await supabaseAdmin
    .from("bookings").select("id, status, created_at, customer_name, service_name, starts_at")
    .eq("id", bookingId).maybeSingle();
  if (!booking || !shouldPushBooking(booking)) return { sent: 0, reason: "ignored" };

  // One delivery per booking, even if the event arrives twice.
  const { data: claimed } = await supabaseAdmin
    .from("booking_push_deliveries").upsert({ booking_id: booking.id }, { onConflict: "booking_id", ignoreDuplicates: true })
    .select("booking_id");
  if (!claimed?.length) return { sent: 0, reason: "duplicate" };

  const { data: subs } = await supabaseAdmin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth");
  const admins = new Map<string, boolean>();
  const targets = [];
  for (const s of subs ?? []) {
    if (!admins.has(s.user_id)) {
      const { data } = await supabaseAdmin.rpc("has_role", { _user_id: s.user_id, _role: "admin" });
      admins.set(s.user_id, data === true);
    }
    if (admins.get(s.user_id)) targets.push(s);
  }

  const data = buildBookingPushData(booking, fmtDateTime(booking.starts_at));
  const vapid = { subject: "https://studiotalitagarcia.lovable.app", publicKey: VAPID_PUBLIC_KEY, privateKey };
  let sent = 0;
  for (let i = 0; i < targets.length; i += 5) {
    await Promise.all(targets.slice(i, i + 5).map(async (s) => {
      try {
        const payload = await buildPushPayload(
          { data, options: { ttl: 86400, urgency: "high", topic: booking.id.replace(/-/g, "").slice(0, 32) } },
          { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } },
          vapid,
        );
        const res = await fetch(s.endpoint, payload);
        if (res.status === 404 || res.status === 410) await supabaseAdmin.from("push_subscriptions").delete().eq("id", s.id);
        else if (res.ok) sent++;
        else console.error("Falha no envio de notificação push", res.status);
      } catch {
        console.error("Falha no envio de notificação push");
      }
    }));
  }
  return { sent };
}
