import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/complete-bookings")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("complete_finished_bookings");
        if (error) {
          console.error("Falha ao concluir agendamentos encerrados", error.code);
          return Response.json({ success: false }, { status: 500 });
        }
        return Response.json({ success: true, completed: data });
      },
    },
  },
});
