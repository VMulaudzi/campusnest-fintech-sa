import { createFileRoute } from "@tanstack/react-router";

/**
 * Scheduled Grow-Link Thrive risk-alert notifications: new alerts, follow-up
 * reminders before the response deadline, and escalation once it passes.
 * Called by pg_cron.
 */
export const Route = createFileRoute("/api/public/cron/thrive-alert-escalation")({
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
            action: "thrive-alert-escalation",
            outcome: "error",
            subject: "thrive-alert-escalation",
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
            action: "thrive-alert-escalation",
            outcome: "denied",
            subject: "thrive-alert-escalation",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "thrive-alert-escalation", true, { phase: "authorized" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runThriveEscalation } = await import("@/lib/thrive-escalation.server");
        try {
          const result = await runThriveEscalation(supabaseAdmin, { limit: 100 });
          return Response.json({ ok: true, ...result });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Thrive escalation run failed";
          console.error("thrive-alert-escalation cron failed", message);
          await logCronResult(request, "thrive-alert-escalation", false, { error: message });
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
