import { createFileRoute } from "@tanstack/react-router";

/**
 * Daily run of scheduled maintenance digest reports. Each account with a
 * weekly/monthly digest that is due receives an email and/or in-app notice
 * ranking their buildings by open demand and projected issues.
 * Called by pg_cron.
 */
export const Route = createFileRoute("/api/public/cron/maintenance-digest")({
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
            action: "maintenance-digest",
            outcome: "error",
            subject: "maintenance-digest",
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
            action: "maintenance-digest",
            outcome: "denied",
            subject: "maintenance-digest",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "maintenance-digest", true, { phase: "authorized" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runDueDigests } = await import("@/lib/maintenance-digest.server");
        try {
          const result = await runDueDigests(supabaseAdmin, { limit: 100 });
          return Response.json({ ok: true, ...result });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Digest run failed";
          console.error("maintenance-digest cron failed", message);
          await logCronResult(request, "maintenance-digest", false, { error: message });
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
