import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adminBookingSchema } from "./admin-booking-schema";
import { z } from "zod";

export const saveAdminBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminBookingSchema.extend({
    id: z.string().uuid().optional(), serviceId: z.string().uuid().optional(), addonIds: z.array(z.string().uuid()).default([]),
    paidDepositCents: z.number().int().min(0).max(10_000_000).default(0),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { checkFinanceAdmin } = await import("./finance-access.server");
    await checkFinanceAdmin(context.supabase, context.userId);
    if (data.id) {
      const { error } = await context.supabase.rpc("admin_reschedule_booking", {
        _id: data.id, _starts_at: data.startsAt, _name: data.name, _phone: data.phone, _email: data.email,
      });
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    if (!data.serviceId) throw new Error("service_unavailable");
    const { data: id, error } = await context.supabase.rpc("admin_create_booking", {
      _service_id: data.serviceId, _addon_ids: data.addonIds, _starts_at: data.startsAt,
      _name: data.name, _phone: data.phone, _email: data.email, _paid_deposit_cents: data.paidDepositCents,
    });
    if (error) throw new Error(error.message);
    return { id };
  });