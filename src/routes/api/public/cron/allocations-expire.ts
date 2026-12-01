import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/cron/allocations-expire")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.CRON_SECRET;
        if (!secret) {
          console.error("CRON_SECRET is not configured; refusing cron request");
          const { logSecurityEvent, requestAuditMeta } = await import(
            "@/lib/security-audit.server"
          );
          await logSecurityEvent({
            category: "cron",
            action: "allocations-expire",
            outcome: "error",
            subject: "allocations-expire",
            ...requestAuditMeta(request),
            detail: { reason: "cron_secret_not_configured", status: 503 },
          });
          return new Response("Cron endpoint not configured", { status: 503 });
        }
        const header = request.headers.get("x-cron-secret");
        if (header !== secret) {
          const { logSecurityEvent, requestAuditMeta } = await import(
            "@/lib/security-audit.server"
          );
          await logSecurityEvent({
            category: "cron",
            action: "allocations-expire",
            outcome: "denied",
            subject: "allocations-expire",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "allocations-expire", true, { phase: "authorized" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("expire_lapsed_allocations");
        if (error) {
          console.error("expire_lapsed_allocations failed", error);
          await logCronResult(request, "allocations-expire", false, { error: error.message });
          return Response.json({ ok: false, error: error.message }, { status: 500 });
        }
        return Response.json({ ok: true, ended: data ?? 0 });
      },
    },
  },
});
