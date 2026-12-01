import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { VAPID_PUBLIC_KEY } from "@/lib/booking-notifications";
import { Button } from "@/components/ui/button";

type State = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on" | "busy";

function keyBytes(base64: string) {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function PushToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState(ios && !standalone ? "ios-install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") { setState("denied"); return; }
    navigator.serviceWorker.getRegistration("/push-sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setState(sub && Notification.permission === "granted" ? "on" : "off"))
      .catch(() => setState("off"));
  }, []);

  async function enable() {
    setError(null); setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setState(permission === "denied" ? "denied" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/push-sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
      const json = sub.toJSON();
      const { error: saveError } = await supabase.from("push_subscriptions").upsert(
        { user_id: userId, endpoint: sub.endpoint, p256dh: json.keys?.["p256dh"] ?? "", auth: json.keys?.["auth"] ?? "" },
        { onConflict: "endpoint" },
      );
      if (saveError) throw saveError;
      setState("on");
    } catch {
      setError("Não foi possível ativar neste aparelho. Abra o painel pelo site publicado e tente novamente.");
      setState("off");
    }
  }

  async function disable() {
    setState("busy");
    const reg = await navigator.serviceWorker.getRegistration("/push-sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
  }

  if (state === "checking") return null;
  return (
    <div className="border-t border-border px-4 py-3 text-sm">
      {state === "ios-install" && <p className="text-muted-foreground">No iPhone, toque em Compartilhar → “Adicionar à Tela de Início” e abra o painel pelo ícone para ativar os avisos no celular.</p>}
      {state === "unsupported" && <p className="text-muted-foreground">Este navegador não permite avisos no celular.</p>}
      {state === "denied" && <p className="text-muted-foreground">Os avisos estão bloqueados. Libere as notificações deste site nas configurações do navegador.</p>}
      {(state === "off" || state === "busy") && (
        <Button size="sm" className="w-full" onClick={enable} disabled={state === "busy"}><BellRing />Ativar avisos no celular</Button>
      )}
      {state === "on" && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Avisos no celular ativos</span>
          <Button size="sm" variant="outline" onClick={disable}>Desativar</Button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}
