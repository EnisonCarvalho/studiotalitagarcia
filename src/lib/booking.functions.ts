import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export const listCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const sb = publicClient();
  const [s, a, st] = await Promise.all([
    sb.from("services").select("id,name,category,description,price_cents,duration_min,allows_addons,sort").eq("active", true).order("sort"),
    sb.from("addons").select("id,name,price_cents,duration_min,sort").eq("active", true).order("sort"),
    sb.from("settings").select("deposit_percent").eq("id", 1).single(),
  ]);
  if (s.error || a.error) {
    console.error(s.error ?? a.error);
    return { services: [], addons: [], depositPercent: 50, error: "Não foi possível carregar os serviços." };
  }
  return { services: s.data, addons: a.data, depositPercent: st.data?.deposit_percent ?? 50, error: null as string | null };
});

const idSchema = z.object({ id: z.string().uuid() });

/** Cria (ou reaproveita) a cobrança Pix do sinal para uma reserva pendente. */
export const createPixPayment = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { mpCreatePix, mpToken, payerEmail } = await import("@/lib/mercadopago.server");
    if (!mpToken()) return { ok: false as const, error: "O pagamento online ainda não foi ativado pelo studio. Fale conosco pelo WhatsApp." };
    const { data: b } = await supabaseAdmin.from("bookings").select("*").eq("id", data.id).single();
    if (!b) return { ok: false as const, error: "Reserva não encontrada." };
    if (b.status !== "pending" || !b.hold_expires_at || new Date(b.hold_expires_at) <= new Date())
      return { ok: false as const, error: "Essa reserva não está mais aguardando pagamento." };
    if (b.mp_payment_id) return { ok: true as const };
    try {
      const p = await mpCreatePix({
        bookingId: b.id, amountCents: b.deposit_cents, email: payerEmail(b.customer_email, b.id), name: b.customer_name,
        description: `Sinal - ${b.service_name} - Studio Talita Garcia`, expiresAt: new Date(b.hold_expires_at),
        notificationUrl: "https://studiotalitagarcia.lovable.app/api/public/mercadopago",
      });
      await supabaseAdmin.from("bookings").update({ mp_payment_id: p.id, payment_status: p.status, pix_qr_code: p.qr, pix_qr_base64: p.qrBase64 }).eq("id", b.id).is("mp_payment_id", null);
      await supabaseAdmin.from("booking_events").insert({ booking_id: b.id, kind: "pix_created", data: { payment_id: p.id } });
      return { ok: true as const };
    } catch (e) {
      console.error(e);
      return { ok: false as const, error: "Não foi possível gerar o Pix agora. Tente novamente em instantes." };
    }
  });

/** Configuração pública do pagamento (chave publishable do SDK; segura para o navegador). */
export const getPaymentConfig = createServerFn({ method: "GET" }).handler(async () => {
  const { mpPublicKey } = await import("@/lib/mercadopago.server");
  return { publicKey: mpPublicKey() ?? null };
});

const cardSchema = z.object({
  id: z.string().uuid(),
  token: z.string().min(10).max(200),
  paymentMethodId: z.string().min(2).max(30),
  issuerId: z.union([z.string().max(30), z.number()]).nullish(),
  installments: z.number().int().min(1).max(12),
  payerEmail: z.string().email().max(200).optional(),
  identificationType: z.string().max(10).optional(),
  identificationNumber: z.string().max(20).optional(),
});

/** Processa o pagamento com cartão (Checkout Transparente). O token do cartão é gerado pelo SDK oficial no navegador. */
export const createCardPayment = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => cardSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { mpCreateCardPayment, mpToken, payerEmail } = await import("@/lib/mercadopago.server");
    if (!mpToken()) return { ok: false as const, error: "O pagamento online ainda não foi ativado pelo studio. Fale conosco pelo WhatsApp." };
    const { data: b } = await supabaseAdmin.from("bookings").select("*").eq("id", data.id).single();
    if (!b) return { ok: false as const, error: "Reserva não encontrada." };
    if (b.status !== "pending" || !b.hold_expires_at || new Date(b.hold_expires_at) <= new Date())
      return { ok: false as const, error: "Essa reserva não está mais aguardando pagamento." };
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${b.id}:${data.token}`));
      const idempotencyKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const p = await mpCreateCardPayment({
        bookingId: b.id, amountCents: b.deposit_cents, description: `Sinal - ${b.service_name} - Studio Talita Garcia`,
        email: data.payerEmail || payerEmail(b.customer_email, b.id),
        token: data.token, paymentMethodId: data.paymentMethodId, issuerId: data.issuerId ?? undefined, installments: data.installments,
        identificationType: data.identificationType, identificationNumber: data.identificationNumber,
        idempotencyKey,
      });
      await supabaseAdmin.from("bookings").update({ mp_payment_id: p.id, payment_status: p.status }).eq("id", b.id);
      await supabaseAdmin.from("booking_events").insert({ booking_id: b.id, kind: "card_payment", data: { payment_id: p.id, status: p.status, detail: p.detail } });
      await supabaseAdmin.rpc("apply_payment_status", { _booking_id: b.id, _payment_id: p.id, _mp_status: p.status });
      if (p.status === "approved") return { ok: true as const, status: "approved" as const };
      if (p.status === "rejected") return { ok: false as const, error: "Pagamento recusado pelo cartão. Confira os dados ou tente outro cartão." };
      return { ok: false as const, error: "Pagamento em análise. Se for aprovado, a confirmação aparece aqui automaticamente." };
    } catch (e) {
      console.error(e);
      return { ok: false as const, error: "Não foi possível processar o cartão agora. Tente novamente." };
    }
  });

/** Status público da reserva. Enquanto pendente, consulta o Mercado Pago (fonte da verdade). */
export const getBookingStatus = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: b } = await supabaseAdmin.from("bookings").select("id,status,mp_payment_id,deposit_cents").eq("id", data.id).single();
    if (b && (b.status === "pending" || b.status === "expired") && b.mp_payment_id) {
      try {
        const { mpSearchByReference, mpGetPayment } = await import("@/lib/mercadopago.server");
        const payments = await mpSearchByReference(b.id);
        const p = payments.find((x) => x.status === "approved") ?? payments[0];
        if (p) {
          const payment = await mpGetPayment(String(p.id));
          if (payment.external_reference === b.id && Math.round(payment.transaction_amount * 100) === b.deposit_cents) {
            const { error } = await supabaseAdmin.rpc("apply_payment_status", { _booking_id: b.id, _payment_id: String(payment.id), _mp_status: payment.status });
            if (error) throw new Error("payment_status_update_failed");
          }
        }
      } catch (e) {
        console.error("status refresh failed", e);
      }
    }
    const { data: pub } = await supabaseAdmin.rpc("get_booking_public", { _id: data.id }).maybeSingle();
    return pub ?? null;
  });
