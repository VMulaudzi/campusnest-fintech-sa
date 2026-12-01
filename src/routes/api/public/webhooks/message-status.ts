import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Delivery / read status webhook for provider notifications (email + WhatsApp).
 *
 * Email: point the Resend webhook at this URL (signing secret in
 * RESEND_WEBHOOK_SECRET). WhatsApp: set this URL as the Twilio status callback
 * (form-encoded MessageSid / MessageStatus).
 *
 * Every event is matched to public.message_log via provider_ref and appended to
 * public.message_events, which rolls up delivered/read timestamps on the message.
 */

function verifySvixSignature(opts: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
}): boolean {
  const { secret, id, timestamp, signature, body } = opts;
  if (!id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  const expectedBuf = Buffer.from(expected);
  return signature.split(" ").some((part) => {
    const sig = part.includes(",") ? part.split(",")[1] : part;
    const candidate = Buffer.from(sig ?? "");
    return candidate.length === expectedBuf.length && timingSafeEqual(candidate, expectedBuf);
  });
}

const EMAIL_STATUS: Record<string, string> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.opened": "read",
  "email.clicked": "clicked",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

const WHATSAPP_STATUS: Record<string, string> = {
  queued: "queued",
  sending: "sent",
  sent: "sent",
  delivered: "delivered",
  read: "read",
  undelivered: "undelivered",
  failed: "failed",
};

export const Route = createFileRoute("/api/public/webhooks/message-status")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const contentType = request.headers.get("content-type") ?? "";
        const raw = await request.text();

        let providerRef: string | null = null;
        let status: string | null = null;
        let detail: string | null = null;
        let occurredAt: string | null = null;
        let source = "webhook";

        if (contentType.includes("application/x-www-form-urlencoded")) {
          // ---- Twilio (WhatsApp) status callback ----
          // Fail closed: without a configured token anyone could spoof statuses.
          const token = process.env["TWILIO_STATUS_TOKEN"];
          if (!token) {
            return new Response("Webhook not configured", { status: 503 });
          }
          const url = new URL(request.url);
          if (url.searchParams.get("token") !== token) {
            return new Response("Unauthorized", { status: 401 });
          }
          const form = new URLSearchParams(raw);
          providerRef = form.get("MessageSid") ?? form.get("SmsSid");
          const twilioStatus = (form.get("MessageStatus") ?? form.get("SmsStatus") ?? "").toLowerCase();
          status = WHATSAPP_STATUS[twilioStatus] ?? (twilioStatus || null);
          const errorCode = form.get("ErrorCode");
          detail = errorCode ? `Twilio error ${errorCode}` : null;
          source = "twilio";
        } else {
          // ---- Resend (email) webhook ----
          const secret = process.env["RESEND_WEBHOOK_SECRET"];
          // Fail closed: unsigned events must never reach the database.
          if (!secret) {
            return new Response("Webhook not configured", { status: 503 });
          }
          const ok = verifySvixSignature({
            secret,
            id: request.headers.get("svix-id"),
            timestamp: request.headers.get("svix-timestamp"),
            signature: request.headers.get("svix-signature"),
            body: raw,
          });
          if (!ok) return new Response("Invalid signature", { status: 401 });
          let event: { type?: string; created_at?: string; data?: Record<string, unknown> };
          try {
            event = JSON.parse(raw);
          } catch {
            return new Response("Invalid JSON", { status: 400 });
          }
          const data = (event.data ?? {}) as Record<string, any>;
          providerRef = (data.email_id as string) ?? (data.id as string) ?? null;
          status = EMAIL_STATUS[event.type ?? ""] ?? null;
          detail = data.bounce?.message ?? data.reason ?? null;
          occurredAt = event.created_at ?? null;
          source = "resend";
        }

        if (!providerRef || !status) {
          return Response.json({ ok: true, ignored: true });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: message } = await supabaseAdmin
          .from("message_log")
          .select("id")
          .eq("provider_ref", providerRef)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!message) return Response.json({ ok: true, matched: false });

        const { error } = await supabaseAdmin.from("message_events").insert({
          message_id: message.id,
          status,
          detail,
          source,
          provider_ref: providerRef,
          occurred_at: occurredAt ?? new Date().toISOString(),
        });
        if (error) {
          console.error("message-status webhook insert failed", error.message);
          return Response.json({ ok: false, error: error.message }, { status: 500 });
        }

        return Response.json({ ok: true, matched: true, status });
      },
    },
  },
});
