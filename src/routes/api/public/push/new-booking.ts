import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Called by the database trigger on new bookings. It returns no private data and
// only alerts admins about a real, fresh, pending booking, once per booking.
export const Route = createFileRoute("/api/public/push/new-booking")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = z.object({ booking_id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ ok: false }, { status: 400 });
        const { sendNewBookingPush } = await import("@/lib/web-push.server");
        await sendNewBookingPush(parsed.data.booking_id);
        return Response.json({ ok: true });
      },
    },
  },
});
