import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const FESTIVE_THEMES = [{ id: "original", label: "Original" }, { id: "christmas", label: "Natalino" }] as const;
export type FestiveTheme = (typeof FESTIVE_THEMES)[number]["id"];
export function festiveTheme(value: unknown): FestiveTheme {
  return value === "christmas" ? "christmas" : "original";
}
export const themeQueryKey = ["public-festive-theme"];

export function useFestiveTheme() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: themeQueryKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("settings").select("festive_theme").eq("id", 1).single();
      if (error) throw error;
      return festiveTheme(data.festive_theme);
    },
    staleTime: 0,
  });
  useEffect(() => {
    let subscribed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void qc.invalidateQueries({ queryKey: themeQueryKey }); }, 100);
    };
    // Public, data-free doorbell: always re-read the protected configuration,
    // never trust a broadcast payload as the selected theme.
    const channel = supabase.channel("studio-public-theme")
      .on("broadcast", { event: "changed" }, refresh)
      .subscribe(status => {
        if (status !== "SUBSCRIBED") return;
        const state = qc.getQueryState(themeQueryKey);
        if (subscribed || (state?.fetchStatus !== "fetching" && Date.now() - (state?.dataUpdatedAt ?? 0) > 10000)) refresh();
        subscribed = true;
      });
    return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [qc]);
  return query;
}