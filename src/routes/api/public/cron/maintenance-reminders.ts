import { createFileRoute } from "@tanstack/react-router";

/**
 * Scheduled reminders for assigned service providers whose maintenance jobs are
 * still open as the due date approaches (72h, 24h) or has passed (overdue).
 * Called by pg_cron.
 */
export const Route = createFileRoute("/api/public/cron/maintenance-reminders")({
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
            action: "maintenance-reminders",
            outcome: "error",
            subject: "maintenance-reminders",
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
            action: "maintenance-reminders",
            outcome: "denied",
            subject: "maintenance-reminders",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "maintenance-reminders", true, { phase: "authorized" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendDueReminders } = await import("@/lib/maintenance-reminders.server");
        try {
          const result = await sendDueReminders(supabaseAdmin, { limit: 50 });
          return Response.json({ ok: true, ...result });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Reminder run failed";
          console.error("maintenance-reminders cron failed", message);
          await logCronResult(request, "maintenance-reminders", false, { error: message });
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
