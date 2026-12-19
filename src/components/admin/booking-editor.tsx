import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { saveAdminBooking } from "@/lib/admin-booking.functions";
import { getAdminClientOptions } from "@/lib/clients.functions";
import { brl, fmtTime, friendlyError, localDay, manualPayment, totals } from "@/lib/booking-rules";

type Booking = Database["public"]["Tables"]["bookings"]["Row"];
type EditableBooking = Pick<Booking, "id" | "customer_name" | "customer_phone" | "customer_email" | "starts_at" | "service_id" | "service_name" | "duration_min" | "total_cents" | "client_id">;
const input = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

export function BookingEditor({ booking, onClose }: { booking?: EditableBooking; onClose: () => void }) {
  const qc = useQueryClient();
  const save = useServerFn(saveAdminBooking);
  const loadClients = useServerFn(getAdminClientOptions);
  const [clientId, setClientId] = useState(booking?.client_id ?? "new");
  const [clientQuery, setClientQuery] = useState("");
  const [name, setName] = useState(booking?.customer_name ?? "");
  const [phone, setPhone] = useState(booking?.customer_phone ?? "");
  const [email, setEmail] = useState(booking?.customer_email ?? "");
  const [day, setDay] = useState(localDay(booking ? new Date(booking.starts_at) : new Date()));
  const [time, setTime] = useState(booking ? fmtTime(booking.starts_at) : "08:00");
  const [serviceId, setServiceId] = useState(booking?.service_id ?? "");
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [depositPaid, setDepositPaid] = useState<"sim" | "nao">("nao");
  const [depositAmount, setDepositAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const catalog = useQuery({ queryKey: ["admin-editor-catalog"], enabled: !booking, queryFn: async () => {
    const [services, addons] = await Promise.all([supabase.from("services").select("*").eq("active", true).order("sort"), supabase.from("addons").select("*").eq("active", true).order("sort")]);
    if (services.error) throw services.error;
    if (addons.error) throw addons.error;
    return { services: services.data, addons: addons.data };
  } });
  const clients = useQuery({ queryKey: ["admin-client-options", clientQuery, booking?.client_id ?? null], queryFn: () => loadClients({ data: { query: clientQuery, includeId: booking?.client_id ?? null } }), staleTime: 0 });
  const service = catalog.data?.services.find((s) => s.id === serviceId);
  const selectedAddons = catalog.data?.addons.filter((a) => addonIds.includes(a.id)) ?? [];
  const totalCents = service ? totals(service, selectedAddons).price : 0;
  const paidDepositCents = depositPaid === "sim" ? Math.round(Number(depositAmount) * 100) : 0;
  const validPaidDeposit = depositPaid === "nao" || (Number.isFinite(paidDepositCents) && paidDepositCents > 0 && paidDepositCents <= totalCents);
  const remainingCents = validPaidDeposit ? totalCents - paidDepositCents : totalCents;

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      if (!booking && (!service || !validPaidDeposit)) throw new Error(service ? "invalid_deposit" : "service_unavailable");
      const payment = booking ? null : manualPayment(totalCents, paidDepositCents);
      await save({ data: { name, phone, email, startsAt: new Date(`${day}T${time}:00-03:00`).toISOString(), addonIds,
        paidDepositCents: payment?.depositCents ?? 0,
        clientId: clientId === "new" ? null : clientId, createClient: clientId === "new",
        ...(booking ? { id: booking.id } : { serviceId }) } });
      await Promise.all(["admin-bookings", "slots", "admin-audit", "management-data", "finance-audit"].map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast.success(booking ? "Agendamento atualizado." : "Agendamento manual cadastrado. Nenhuma cobrança foi criada.");
      onClose();
    } catch (err) { toast.error(friendlyError(err instanceof Error ? err.message : "")); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="grid gap-4">
    {!booking && <>
      <label className="grid gap-1 text-sm">Serviço<select required className={input} value={serviceId} onChange={(e) => { setServiceId(e.target.value); setAddonIds([]); setDepositAmount(""); }}><option value="">Selecionar serviço</option>{catalog.data?.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {brl(s.price_cents)} · {s.duration_min} min</option>)}</select></label>
      {service?.allows_addons && <fieldset className="grid gap-2 text-sm"><legend className="mb-2">Adicionais</legend>{catalog.data?.addons.map((a) => <label key={a.id} className="flex items-center gap-2"><input type="checkbox" checked={addonIds.includes(a.id)} onChange={(e) => setAddonIds(e.target.checked ? [...addonIds, a.id] : addonIds.filter((id) => id !== a.id))} />{a.name} · {brl(a.price_cents)}</label>)}</fieldset>}
      <fieldset className="grid gap-2 text-sm">
        <legend>Cliente pagou sinal?</legend>
        <div className="flex gap-5">
          <label className="flex items-center gap-2"><input type="radio" name="deposit-paid" value="sim" checked={depositPaid === "sim"} onChange={() => setDepositPaid("sim")} />Sim</label>
          <label className="flex items-center gap-2"><input type="radio" name="deposit-paid" value="nao" checked={depositPaid === "nao"} onChange={() => { setDepositPaid("nao"); setDepositAmount(""); }} />Não</label>
        </div>
      </fieldset>
      {depositPaid === "sim" && <label className="grid gap-1 text-sm">Valor do sinal pago (R$)<input className={input} required type="number" inputMode="decimal" min="0.01" step="0.01" max={totalCents > 0 ? (totalCents / 100).toFixed(2) : undefined} value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} placeholder="0,00" /></label>}
      {service && <p className="rounded-lg bg-muted p-3 text-sm" aria-live="polite">Total {brl(totalCents)} · Restante a pagar <strong>{brl(remainingCents)}</strong></p>}
    </>}
    {booking && <p className="text-sm text-muted-foreground">{booking.service_name} · {booking.duration_min} min · {brl(booking.total_cents)}</p>}
    <div className="grid gap-3 rounded-lg border border-border p-3">
      <label className="grid gap-1 text-sm">Buscar cliente cadastrada<input className={input} maxLength={100} value={clientQuery} onChange={(e) => setClientQuery(e.target.value)} placeholder="Nome ou telefone" /></label>
      <label className="grid gap-1 text-sm">Cliente<select className={input} value={clientId} onChange={(e) => {
        const id = e.target.value; setClientId(id);
        const selected = clients.data?.rows.find(c => c.id === id);
        if (selected) { setName(selected.name); setPhone(selected.phone); setEmail(selected.email); }
      }}><option value="new">Cadastrar nova cliente</option>{clients.data?.rows.map(c => <option key={c.id} value={c.id}>{c.name} · {c.phone} · {c.id.slice(0, 8)}</option>)}</select></label>
      {clients.isError && <p role="alert" className="text-sm text-destructive">Não foi possível consultar as clientes cadastradas.</p>}
      <p className="text-xs text-muted-foreground">Cada cadastro possui identificação própria. Em caso de dúvida, cadastre uma nova cliente; o vínculo pode ser corrigido aqui sem alterar pagamentos.</p>
    </div>
    <label className="grid gap-1 text-sm">Nome da cliente<input className={input} required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label className="grid gap-1 text-sm">WhatsApp<input className={input} required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
    <label className="grid gap-1 text-sm">E-mail (opcional)<input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    <div className="grid grid-cols-2 gap-3"><label className="grid gap-1 text-sm">Data<input className={input} required type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label><label className="grid gap-1 text-sm">Horário<input className={input} required type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label></div>
    <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Voltar</Button><Button disabled={busy || (!booking && (!serviceId || !validPaidDeposit))} type="submit">{busy ? <Loader2 className="animate-spin" /> : <Save />}Salvar</Button></div>
  </form>;
}