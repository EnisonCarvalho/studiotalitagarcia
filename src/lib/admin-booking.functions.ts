import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adminBookingSchema } from "./admin-booking-schema";
import { z } from "zod";

export const saveAdminBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminBookingSchema.extend({
    id: z.string().uuid().optional(), serviceId: z.string().uuid().optional(), addonIds: z.array(z.string().uuid()).default([]),
    paidDepositCents: z.number().int().min(0).max(10_000_000).default(0),
    clientId: z.string().uuid().nullable(), createClient: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { checkFinanceAdmin } = await import("./finance-access.server");
    await checkFinanceAdmin(context.supabase, context.userId);
    if (!data.createClient && !data.clientId) throw new Error("invalid_client");
    const linkedClient = data.createClient ? null : data.clientId;
    if (data.id) {
      const { error } = await context.supabase.rpc("admin_reschedule_booking", {
        _id: data.id, _starts_at: data.startsAt, _name: data.name, _phone: data.phone, _email: data.email,
        _client_id: linkedClient as string, _create_client: data.createClient,
      });
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    if (!data.serviceId) throw new Error("service_unavailable");
    const { data: id, error } = await context.supabase.rpc("admin_create_booking", {
      _service_id: data.serviceId, _addon_ids: data.addonIds, _starts_at: data.startsAt,
      _name: data.name, _phone: data.phone, _email: data.email, _paid_deposit_cents: data.paidDepositCents,
      _client_id: linkedClient as string,
    });
    if (error) throw new Error(error.message);
    return { id };
  });
/** Reconcile only the visible reservations, on opening the agenda; never poll or charge. */
export const reconcileAdminBookings = createServerFn({ method: "POST" })
 .middleware([requireSupabaseAuth])
 .inputValidator(input => z.object({ ids: z.array(z.string().uuid()).max(500) }).parse(input))
 .handler(async ({ data, context }) => {
  const { checkFinanceAdmin } = await import('./finance-access.server');
  await checkFinanceAdmin(context.supabase, context.userId);
  if (!data.ids.length) return { changed: false, failed: false };
  const { data: rows, error } = await context.supabase.from('bookings').select('id,status,mp_payment_id,deposit_cents,admin_status_override,deleted_at').in('id', data.ids).in('status',['pending','expired']).is('deleted_at',null).eq('admin_status_override',false);
  if (error) throw new Error('Não foi possível conferir os pagamentos.');
  const { reconcileBookingPayment } = await import('./booking-reconciliation.server');
  let changed=false, failed=false;
  const verified: string[]=[];
  for (const row of rows ?? []) {
   try { changed=(await reconcileBookingPayment(row)) || changed; verified.push(row.id); }
   catch { failed=true; }
  }
  if (verified.length) {
   const expired=await context.supabase.from('bookings').update({status:'expired',payment_status:'expired'}).in('id',verified).eq('status','pending').eq('admin_status_override',false).is('deleted_at',null).is('paid_at',null).not('payment_status','in','(approved,approved_conflict,manual_paid,manual_unpaid)').lte('hold_expires_at',new Date().toISOString()).select('id');
   if(expired.error) throw new Error('Não foi possível atualizar as reservas vencidas.');
   changed=Boolean(expired.data?.length) || changed;
  }
  return { changed, failed };
 });
