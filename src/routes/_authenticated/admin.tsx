import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LOGO } from "@/content/site";
import { AgendaTab } from "@/components/admin/agenda-tab";
import { BookingNotifications } from "@/components/admin/booking-notifications";
import { ServicesTab, AddonsTab } from "@/components/admin/catalog-tabs";
import { HoursTab, BlocksTab, SettingsTab } from "@/components/admin/schedule-tabs";
import { Button } from "@/components/ui/button";
import { hasVerifiedAdmin } from "@/lib/admin-booking-schema";
import { FinanceTab } from "@/components/admin/finance-tab";
import { AttendanceTab } from "@/components/admin/attendance-tab";
import { ClientsTab } from "@/components/admin/clients-tab";
import { useManagementRealtime } from "@/components/admin/management-shared";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Painel | Studio Talita Garcia" },
      { name: "description", content: "Painel administrativo de agenda, serviços e horários." },
      { property: "og:title", content: "Painel | Studio Talita Garcia" },
      { property: "og:description", content: "Painel administrativo do studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { booking?: string; section?: string; panel?: string; preset?: string; from?: string; to?: string; client?: string; service?: string; category?: string; clientQuery?: string; clientSort?: string; clientPage?: string; clientId?: string } => {
    const result: Record<string, string> = {};
    for (const key of ["booking", "section", "panel", "preset", "from", "to", "client", "service", "category", "clientQuery", "clientSort", "clientPage", "clientId"]) {
      if (typeof search[key] === "string") result[key] = search[key];
    }
    return result;
  },
  component: Admin,
});

const tabs = [["agenda", "Agenda"], ["servicos", "Serviços"], ["adicionais", "Adicionais"], ["horarios", "Horários"], ["bloqueios", "Folgas e bloqueios"], ["ajustes", "Ajustes"], ["financeiro", "Financeiro"], ["atendimentos", "Atendimentos"], ["clientes", "Clientes"]] as const;

function Admin() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [legacyTab, setLegacyTab] = useState<(typeof tabs)[number][0]>("agenda");
  const search = Route.useSearch();
  const tab = search.section === "financeiro" || search.section === "atendimentos" || search.section === "clientes" ? search.section : legacyTab;
  const setTab = useCallback((value: (typeof tabs)[number][0]) => {
    if (value === "financeiro" || value === "atendimentos" || value === "clientes") navigate({ to: "/admin", search: { section: value } });
    else { setLegacyTab(value); navigate({ to: "/admin", search: {} }); }
  }, [navigate]);
  const [openBookingId, setOpenBookingId] = useState<string | null>(null);
  const openBooking = useCallback((id: string) => { setTab("agenda"); setOpenBookingId(id); }, [setTab]);
  const { booking: bookingFromLink } = Route.useSearch();
  useEffect(() => {
    if (!bookingFromLink) return;
    openBooking(bookingFromLink);
    navigate({ to: "/admin", search: {}, replace: true });
  }, [bookingFromLink, openBooking, navigate]);
  const clearOpenBooking = useCallback(() => setOpenBookingId(null), []);
  const role = useQuery({
    queryKey: ["is-admin", user.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
      if (error) throw error;
      return hasVerifiedAdmin(data === true, user.email_confirmed_at ?? null);
    },
  });

  useManagementRealtime(user.id, role.data === true);

  async function signOut() {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <Link to="/" className="flex items-center gap-3"><img src={LOGO} alt="" className="h-10 w-10" /><span className="font-serif text-xl">Painel do Studio</span></Link>
          <div className="flex items-center gap-1">
            {role.data && <BookingNotifications userId={user.id} onOpenBooking={openBooking} />}
            <Button variant="ghost" onClick={signOut} className="text-muted-foreground"><LogOut />Sair</Button>
          </div>
        </div>
      </header>
      {role.isLoading ? (
        <p className="flex justify-center gap-2 p-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Carregando…</p>
      ) : !role.data ? (
        <div className="mx-auto max-w-md p-10 text-center">
          <h1 className="text-3xl">Acesso restrito</h1>
           <p className="mt-2 text-muted-foreground">{!user.email_confirmed_at ? `Confirme o e-mail ${user.email} pelo link recebido para liberar seu acesso.` : `Esta conta (${user.email}) não tem permissão de administradora.`}</p>
        </div>
      ) : (
        <main className="mx-auto max-w-6xl px-5 py-6">
          <nav className="mb-6 flex gap-2 overflow-x-auto pb-1" aria-label="Seções do painel">
            {tabs.map(([k, l]) => (
               <Button variant={tab === k ? "default" : "outline"} key={k} onClick={() => setTab(k)} aria-pressed={tab === k}
                 className="rounded-full">{l}</Button>
            ))}
          </nav>
          {tab === "agenda" && <AgendaTab openBookingId={openBookingId} onBookingOpened={clearOpenBooking} />}
          {tab === "servicos" && <ServicesTab />}
          {tab === "adicionais" && <AddonsTab />}
          {tab === "horarios" && <HoursTab />}
          {tab === "bloqueios" && <BlocksTab />}
          {tab === "ajustes" && <SettingsTab />}
           {tab === "financeiro" && <FinanceTab />}
           {tab === "atendimentos" && <AttendanceTab />}
           {tab === "clientes" && <ClientsTab />}
        </main>
      )}
    </div>
  );
}
