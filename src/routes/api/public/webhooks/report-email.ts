import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Email provider (Resend / Svix-signed) webhook for analytics report emails.
 *
 * Configure this URL in the provider dashboard and store the signing secret as
 * RESEND_WEBHOOK_SECRET. Every delivery event (delivered, bounced, complained,
 * failed, opened, clicked) is matched to the corresponding row in
 * analytics_report_deliveries via the provider reference (email id) and stamped
 * with the bounce/failure reason.
 */

type ProviderEvent = {
  type?: string;
  created_at?: string;
  data?: Record<string, any>;
};

const TERMINAL_FAILURE = new Set(["email.bounced", "email.failed", "email.complained", "email.delivery_delayed"]);

function verifySvixSignature(opts: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
}): boolean {
  const { secret, id, timestamp, signature, body } = opts;
  if (!id || !timestamp || !signature) return false;

  // Reject replays older than 5 minutes.
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  const expectedBuf = Buffer.from(expected);

  // Header format: "v1,<sig> v1,<sig2>"
  return signature.split(" ").some((part) => {
    const sig = part.includes(",") ? part.split(",")[1] : part;
    const candidate = Buffer.from(sig ?? "");
    return candidate.length === expectedBuf.length && timingSafeEqual(candidate, expectedBuf);
  });
}

function describe(event: ProviderEvent): { status: string; reason: string | null; bounceType: string | null } {
  const data = event.data ?? {};
  const bounce = data.bounce ?? {};
  switch (event.type) {
    case "email.delivered":
      return { status: "delivered", reason: null, bounceType: null };
    case "email.bounced":
      return {
        status: "bounced",
        reason: bounce.message ?? data.reason ?? "The receiving server rejected this message.",
        bounceType: bounce.type ?? bounce.subType ?? null,
      };
    case "email.complained":
      return { status: "complained", reason: "Recipient marked the report as spam.", bounceType: null };
    case "email.delivery_delayed":
      return { status: "delayed", reason: data.reason ?? "Delivery delayed by the receiving server.", bounceType: null };
    case "email.failed":
      return { status: "failed", reason: data.reason ?? data.error ?? "The provider could not send this email.", bounceType: null };
    case "email.opened":
      return { status: "opened", reason: null, bounceType: null };
    case "email.clicked":
      return { status: "clicked", reason: null, bounceType: null };
    default:
      return { status: (event.type ?? "unknown").replace(/^email\./, ""), reason: null, bounceType: null };
  }
}

export const Route = createFileRoute("/api/public/webhooks/report-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.RESEND_WEBHOOK_SECRET;
        if (!secret) {
          return Response.json({ error: "Webhook secret not configured" }, { status: 503 });
        }

        const body = await request.text();
        const ok = verifySvixSignature({
          secret,
          id: request.headers.get("svix-id") ?? request.headers.get("webhook-id"),
          timestamp: request.headers.get("svix-timestamp") ?? request.headers.get("webhook-timestamp"),
          signature: request.headers.get("svix-signature") ?? request.headers.get("webhook-signature"),
          body,
        });
        if (!ok) return new Response("Invalid signature", { status: 401 });

        let event: ProviderEvent;
        try {
          event = JSON.parse(body);
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        const data = event.data ?? {};
        const providerRef: string | null = data.email_id ?? data.id ?? null;
        const to: string[] = Array.isArray(data.to) ? data.to : data.to ? [data.to] : [];
        const email = to[0]?.toLowerCase() ?? null;
        if (!providerRef && !email) return Response.json({ ok: true, matched: 0 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        let query = supabaseAdmin
          .from("analytics_report_deliveries")
          .select("id, events")
          .order("created_at", { ascending: false })
          .limit(1);
        query = providerRef ? query.eq("provider_ref", providerRef) : query.ilike("email", email!);

        const { data: rows, error } = await query;
        if (error) {
          console.error("report-email webhook lookup failed", error.message);
          return Response.json({ error: "Lookup failed" }, { status: 500 });
        }
        const row = rows?.[0];
        if (!row) return Response.json({ ok: true, matched: 0 });

        const { status, reason, bounceType } = describe(event);
        const eventAt = event.created_at ?? new Date().toISOString();
        const history = Array.isArray((row as any).events) ? (row as any).events : [];

        const patch: Record<string, unknown> = {
          delivery_status: status,
          last_event_at: eventAt,
          events: [...history, { type: event.type, at: eventAt, reason, bounce_type: bounceType }].slice(-50),
        };
        if (TERMINAL_FAILURE.has(event.type ?? "")) {
          patch.failure_reason = reason;
          patch.bounce_type = bounceType;
          patch.status = status === "delayed" ? "sent" : "failed";
        }

        const { error: updateError } = await supabaseAdmin
          .from("analytics_report_deliveries")
          .update(patch as never)
          .eq("id", (row as any).id);
        if (updateError) {
          console.error("report-email webhook update failed", updateError.message);
          return Response.json({ error: "Update failed" }, { status: 500 });
        }

        return Response.json({ ok: true, matched: 1, status });
      },
    },
  },
});
