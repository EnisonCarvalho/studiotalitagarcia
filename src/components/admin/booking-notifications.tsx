import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fmtDateTime } from "@/lib/booking-rules";
import { addBookingNotification, type BookingNotification } from "@/lib/booking-notifications";
import { Button } from "@/components/ui/button";
import { PushToggle } from "@/components/admin/push-toggle";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Database } from "@/integrations/supabase/types";

type Booking = Database["public"]["Tables"]["bookings"]["Row"];

export function BookingNotifications({ userId, onOpenBooking }: { userId: string; onOpenBooking: (id: string) => void }) {
  const [items, setItems] = useState<BookingNotification[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const seen = useRef(new Set<string>());
  const storageKey = `studio-admin-booking-notifications:${userId}`;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]") as BookingNotification[];
      const valid = Array.isArray(saved) ? saved.filter((item) => typeof item.id === "string") : [];
      seen.current = new Set(valid.map((item) => item.id));
      setItems(valid);
    } catch {
      setItems([]);
    }
    setLoaded(true);

    const channel = supabase
      .channel(`admin-new-bookings-${userId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bookings" }, (payload) => {
        const booking = payload.new as Booking;
        if (booking.status !== "pending" || seen.current.has(booking.id)) return;
        seen.current.add(booking.id);
        setItems((current) => addBookingNotification(current, booking));
        toast("Novo agendamento realizado", {
          description: `${booking.customer_name} · ${booking.service_name} · ${fmtDateTime(booking.starts_at)}`,
        });
      })
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [userId, storageKey]);

  useEffect(() => {
    if (loaded) localStorage.setItem(storageKey, JSON.stringify(items));
  }, [items, loaded, storageKey]);

  const unread = items.filter((item) => !item.read).length;

  function openBooking(item: BookingNotification) {
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry));
    setOpen(false);
    onOpenBooking(item.id);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notificações, ${unread} não lidas` : "Notificações"}>
          <Bell />
          {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{unread > 9 ? "9+" : unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <h2 className="border-b border-border px-4 py-3 font-medium">Notificações</h2>
        {items.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nenhum novo agendamento.</p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {items.map((item) => (
              <button key={item.id} type="button" onClick={() => openBooking(item)} className={`w-full border-b border-border px-4 py-3 text-left text-sm last:border-0 hover:bg-accent ${item.read ? "text-muted-foreground" : "bg-blush/50"}`}>
                <span className="flex items-center gap-2 font-medium text-foreground">
                  {!item.read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Não lida" />}
                  Novo agendamento realizado
                </span>
                <span className="mt-1 block">{item.customerName}</span>
                <span className="block">{item.serviceName}</span>
                <span className="mt-1 block text-xs">{fmtDateTime(item.startsAt)}</span>
              </button>
            ))}
          </div>
        )}
        <PushToggle userId={userId} />
      </PopoverContent>
    </Popover>
  );
}
