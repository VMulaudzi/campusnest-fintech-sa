import { createFileRoute } from "@tanstack/react-router";

/**
 * Scheduled continuous opportunity scraping.
 * Called by pg_cron; scrapes active sources that are due and stages new
 * listings as inactive drafts for admin review.
 */
export const Route = createFileRoute("/api/public/cron/scrape-opportunities")({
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
            action: "scrape-opportunities",
            outcome: "error",
            subject: "scrape-opportunities",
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
            action: "scrape-opportunities",
            outcome: "denied",
            subject: "scrape-opportunities",
            ...requestAuditMeta(request),
            detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
          });
          return new Response("Unauthorized", { status: 401 });
        }
        const { logCronResult } = await import("@/lib/security-audit.server");
        await logCronResult(request, "scrape-opportunities", true, { phase: "authorized" });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { scrapeDueSources } = await import("@/server/nexus/opportunity-scraping.server");

        try {
          const results = await scrapeDueSources(supabaseAdmin as never, {
            minIntervalMinutes: 55,
            limit: 5,
          });
          return Response.json({
            ok: true,
            scraped: results.length,
            created: results.reduce((sum, r) => sum + ("created" in r ? (r.created ?? 0) : 0), 0),
            results,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Scrape failed";
          console.error("scrape-opportunities cron failed", message);
          await logCronResult(request, "scrape-opportunities", false, { error: message });
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
