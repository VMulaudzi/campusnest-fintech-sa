import { createFileRoute } from "@tanstack/react-router";

/**
 * Maintenance spike alert sweep. Checks every account with alerts switched on
 * and notifies them when a building's open/urgent/demand score for the last
 * 30 days crosses their thresholds. Called by pg_cron.
 */
export const Route = createFileRoute("/api/public/cron/maintenance-alerts")({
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
            action: "maintenance-alerts",
            outcome: "error",
            subject: "maintenance-alerts",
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
            action: "maintenance-alerts",
            outcome: "denied",
            subject: "maintenance-alerts",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "maintenance-alerts", true, { phase: "authorized" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runDueAlerts } = await import("@/lib/maintenance-alerts.server");
        try {
          const result = await runDueAlerts(supabaseAdmin, { limit: 200 });
          return Response.json({ ok: true, accounts: result.accounts, alerted: result.alerted });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Alert run failed";
          console.error("maintenance-alerts cron failed", message);
          await logCronResult(request, "maintenance-alerts", false, { error: message });
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
