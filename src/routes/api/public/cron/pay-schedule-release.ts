import { createFileRoute } from "@tanstack/react-router";

/**
 * Monthly release of due Grow-Link Pay schedule lines. Loads the wallet
 * balance, raises the payment instruction and notifies the student and the
 * merchant. Called by pg_cron each morning.
 */
export const Route = createFileRoute("/api/public/cron/pay-schedule-release")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["CRON_SECRET"];
        if (!secret) {
          console.error("CRON_SECRET is not configured; refusing cron request");
          const { logSecurityEvent, requestAuditMeta } = await import(
            "@/lib/security-audit.server"
          );
          await logSecurityEvent({
            category: "cron",
            action: "pay-schedule-release",
            outcome: "error",
            subject: "pay-schedule-release",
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
            action: "pay-schedule-release",
            outcome: "denied",
            subject: "pay-schedule-release",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "pay-schedule-release", true, { phase: "authorized" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { processScheduleItems } = await import("@/lib/pay-schedules.server");
        try {
          const result = await processScheduleItems(supabaseAdmin, { limit: 200 });
          return Response.json({ ok: true, ...result });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Schedule run failed";
          console.error("pay-schedule-release cron failed", message);
          await logCronResult(request, "pay-schedule-release", false, { error: message });
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
