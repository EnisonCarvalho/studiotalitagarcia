import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { mpGetPayment, mpSearchByReference } from './mercadopago.server';

type Reservation = { id: string; status: string; mp_payment_id: string | null; deposit_cents: number; admin_status_override?: boolean; deleted_at?: string | null };
/** Read-only provider verification; the existing transactional RPC alone changes status. */
export async function reconcileBookingPayment(b: Reservation): Promise<boolean> {
 if (!['pending','expired'].includes(b.status) || !b.mp_payment_id || b.admin_status_override || b.deleted_at) return false;
 const payments = await mpSearchByReference(b.id);
 const candidate = payments.find(p => p.status === 'approved') ?? payments[0];
 const payment = await mpGetPayment(String(candidate?.id ?? b.mp_payment_id));
 if (payment.external_reference !== b.id || Math.round(payment.transaction_amount * 100) !== b.deposit_cents) return false;
 // Expired unpaid reservations keep their recorded status; no redundant writes.
 if (b.status === 'expired' && payment.status !== 'approved') return false;
 const { error } = await supabaseAdmin.rpc('apply_payment_status', { _booking_id: b.id, _payment_id: String(payment.id), _mp_status: payment.status });
 if (error) throw new Error('payment_status_update_failed');
 return payment.status === 'approved';
}
