import { createFileRoute } from "@tanstack/react-router";

/**
 * Inbound WhatsApp messages (Twilio "A message comes in" webhook).
 *
 * Configure the Twilio WhatsApp sender to POST here with ?token=<TWILIO_INBOUND_TOKEN>
 * (falls back to TWILIO_STATUS_TOKEN). Replies are matched to an existing
 * conversation by the student's phone number.
 */

function normalise(raw: string): string {
  const digits = (raw ?? "").replace(/^whatsapp:/, "").replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `+27${digits.slice(1)}`;
  if (digits.startsWith("27")) return `+${digits}`;
  return `+${digits}`;
}

export const Route = createFileRoute("/api/public/webhooks/whatsapp-inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env["TWILIO_INBOUND_TOKEN"] ?? process.env["TWILIO_STATUS_TOKEN"];
        if (!token) return new Response("Webhook not configured", { status: 503 });
        const url = new URL(request.url);
        if (url.searchParams.get("token") !== token) {
          return new Response("Unauthorized", { status: 401 });
        }

        const form = new URLSearchParams(await request.text());
        const from = normalise(form.get("From") ?? "");
        const body = (form.get("Body") ?? "").slice(0, 4000);
        const sid = form.get("MessageSid") ?? form.get("SmsSid");
        const mediaUrl = form.get("MediaUrl0");
        if (!from || (!body && !mediaUrl)) return Response.json({ ok: true, ignored: true });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Student self-service concierge (registered phone + student number).
        let conciergeReply: string | null = null;
        if (body) {
          try {
            const { handleConciergeMessage } = await import("@/lib/whatsapp-concierge.server");
            conciergeReply = await handleConciergeMessage(supabaseAdmin, from, body);
          } catch (e) {
            console.error("WhatsApp concierge failed", e);
          }
        }
        // Always retain inbound messages in the residence inbox, including
        // replies received while the concierge is verifying or helping.
        let { data: thread } = await supabaseAdmin
          .from("whatsapp_threads")
          .select("id, unread_count")
          .eq("phone", from)
          .order("last_message_at", { ascending: false, nullsFirst: false })
          .limit(1)
          .maybeSingle();

        // No conversation yet: find the student by phone and open one in the
        // inbox of whoever runs the residence they live in.
        if (!thread) {
          const { findStudentsByPhone } = await import("@/lib/whatsapp-concierge.server");
          const matches = await findStudentsByPhone(supabaseAdmin, from);
          const student = matches.length === 1
            ? (await supabaseAdmin.from("students").select("id, first_name, last_name, phone").eq("id", matches[0].id).maybeSingle()).data
            : null;

          let ownerUserId: string | null = null;
          let accommodationId: string | null = null;

          if (student) {
            const { data: alloc } = await supabaseAdmin
              .from("allocations")
              .select("id, status, rooms:room_id(accommodation_id)")
              .eq("student_id", (student as { id: string }).id)
              .order("created_at", { ascending: false })
              .limit(5);
            const rows = (alloc ?? []) as Array<{
              status: string;
              rooms: { accommodation_id: string } | null;
            }>;
            const active = rows.find((r) => r.status === "active") ?? rows[0];
            accommodationId = active?.rooms?.accommodation_id ?? null;

            if (accommodationId) {
              const { data: acc } = await supabaseAdmin
                .from("accommodations")
                .select("owner_user_id")
                .eq("id", accommodationId)
                .maybeSingle();
              ownerUserId = (acc as { owner_user_id: string | null } | null)?.owner_user_id ?? null;
            }
          }

          if (!ownerUserId) {
            console.warn("Inbound WhatsApp with no matching conversation", from.slice(0, 6));
            if (conciergeReply) {
              const { twiml } = await import("@/lib/whatsapp-concierge.server");
              return new Response(twiml(conciergeReply), { headers: { "Content-Type": "text/xml" } });
            }
            return Response.json({ ok: true, unmatched: true });
          }

          const s = student as { id: string; first_name: string; last_name: string } | null;
          const { data: created, error: createErr } = await supabaseAdmin
            .from("whatsapp_threads")
            .insert({
              owner_user_id: ownerUserId,
              phone: from,
              student_id: s?.id ?? null,
              accommodation_id: accommodationId,
              display_name: s ? `${s.first_name} ${s.last_name}`.trim() : null,
              unread_count: 0,
            } as never)
            .select("id, unread_count")
            .single();
          if (createErr || !created) {
            console.error("Could not open inbound WhatsApp conversation", createErr);
            return Response.json({ ok: false }, { status: 500 });
          }
          thread = created as unknown as typeof thread;
        }

        const row = thread as unknown as { id: string; unread_count: number };
        const nowIso = new Date().toISOString();

        const { error: messageError } = await supabaseAdmin.from("whatsapp_messages").insert({
          thread_id: row.id,
          direction: "inbound",
          body: body || "(attachment)",
          media_url: mediaUrl,
          status: "received",
          provider_ref: sid,
        } as never);
        if (messageError) return Response.json({ ok: false }, { status: 500 });

        const { error: threadError } = await supabaseAdmin
          .from("whatsapp_threads")
          .update({
            last_message_at: nowIso,
            last_message_preview: (body || "(attachment)").slice(0, 160),
            last_direction: "inbound",
            unread_count: (row.unread_count ?? 0) + 1,
            updated_at: nowIso,
          } as never)
          .eq("id", row.id);
        if (threadError) return Response.json({ ok: false }, { status: 500 });

        if (conciergeReply) {
          const { twiml } = await import("@/lib/whatsapp-concierge.server");
          return new Response(twiml(conciergeReply), { headers: { "Content-Type": "text/xml" } });
        }

        return new Response(
          '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
          { headers: { "Content-Type": "text/xml" } },
        );
      },
    },
  },
});
