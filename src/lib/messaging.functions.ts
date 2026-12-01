import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { assertAnyRole, MESSAGING_ROLES } from "@/lib/authz";
import { sendTwilioMessage, sendTwilioWhatsAppMessage } from "@/server/messaging/twilio.server";

/**
 * Outbound SMS / WhatsApp channel.
 *
 * Delivery uses the Twilio adapter when the Twilio credentials and
 * TWILIO_WHATSAPP_FROM / TWILIO_SMS_FROM are configured.
 * When they are not, the message is still recorded in `message_log` with status
 * "pending_channel" and the UI falls back to a WhatsApp click-to-chat link.
 */

export function normalisePhone(raw: string): string | null {
  const digits = (raw ?? "").replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `+27${digits.slice(1)}`; // South Africa default
  if (digits.startsWith("27")) return `+${digits}`;
  return `+${digits}`;
}

type SendInput = {
  channel: "sms" | "whatsapp";
  to: string;
  body: string;
  context?: string;
  userId?: string;
};

async function deliver(input: SendInput): Promise<{ ok: boolean; ref?: string; error?: string }> {
  const hasTwilio = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
  const from =
    input.channel === "whatsapp"
      ? process.env.TWILIO_WHATSAPP_FROM
      : process.env.TWILIO_SMS_FROM;

  if (!hasTwilio || !from) {
    return { ok: false, error: "channel_not_configured" };
  }

  try {
    // The adapter adds the whatsapp: prefixes itself for WhatsApp sends.
    const sent = input.channel === "whatsapp"
      ? await sendTwilioWhatsAppMessage({ to: input.to, body: input.body })
      : await sendTwilioMessage({ to: input.to, body: input.body });
    return { ok: true, ref: sent.sid };
  } catch (e) {
    console.error(`Twilio send failed: ${(e as Error).message}`);
    return { ok: false, error: (e as Error).message.slice(0, 400) };
  }
}

/** Send one SMS / WhatsApp message and log it. */
export const sendMessage = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: SendInput) => {
    if (d.channel !== "sms" && d.channel !== "whatsapp") throw new Error("Invalid channel");
    if (!d.to || d.to.length > 32) throw new Error("Invalid recipient");
    if (!d.body || d.body.length > 1500) throw new Error("Message body must be 1–1500 characters");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAnyRole(supabase as never, userId, MESSAGING_ROLES, "You are not allowed to send messages.");
    const to = normalisePhone(data.to);
    if (!to) return { ok: false, error: "Invalid phone number" };
    if (!(await isKnownContact(to))) {
      return { ok: false, error: "Messages can only be sent to students, staff or contractors saved in Grow-Link." };
    }

    const result = await deliver({ ...data, to });

    await supabase.from("message_log").insert({
      user_id: data.userId ?? userId,
      channel: data.channel,
      recipient: to,
      body: data.body,
      status: result.ok ? "sent" : result.error === "channel_not_configured" ? "pending_channel" : "failed",
      provider_ref: result.ref ?? null,
      error: result.ok ? null : result.error ?? null,
      context: data.context ?? null,
    });

    if (!result.ok && result.error === "channel_not_configured") {
      return {
        ok: false,
        fallbackUrl: `https://wa.me/${to.replace("+", "")}?text=${encodeURIComponent(data.body)}`,
        error:
          "SMS/WhatsApp sending is not configured yet — connect Twilio and set the sending numbers. Message logged and a click-to-chat link was generated.",
      };
    }
    return { ok: result.ok, error: result.error };
  });

/** Broadcast a Nexus alert to opted-in students on their preferred channels. */
export const broadcastToStudents = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { body: string; userIds?: string[] }) => {
    if (!d.body || d.body.length > 1000) throw new Error("Message body must be 1–1000 characters");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAnyRole(supabase as never, userId, MESSAGING_ROLES, "You are not allowed to broadcast messages.");
    let q = supabase
      .from("student_profiles")
      .select("user_id, full_name, phone, sms_opt_in, whatsapp_opt_in")
      .not("phone", "is", null)
      .limit(500);
    if (data.userIds?.length) q = q.in("user_id", data.userIds);
    const { data: rows, error } = await q;
    if (error) throw error;

    let sent = 0;
    let queued = 0;
    for (const r of rows ?? []) {
      const channel: "sms" | "whatsapp" | null = r.whatsapp_opt_in
        ? "whatsapp"
        : r.sms_opt_in
          ? "sms"
          : null;
      const to = normalisePhone(r.phone ?? "");
      if (!channel || !to) continue;
      const result = await deliver({ channel, to, body: data.body });
      await supabase.from("message_log").insert({
        user_id: r.user_id,
        channel,
        recipient: to,
        body: data.body,
        status: result.ok ? "sent" : result.error === "channel_not_configured" ? "pending_channel" : "failed",
        provider_ref: result.ref ?? null,
        error: result.ok ? null : result.error ?? null,
        context: "nexus_broadcast",
      });
      if (result.ok) sent++;
      else queued++;
    }
    return { sent, queued, total: (rows ?? []).length };
  });

/**
 * True when the number already belongs to someone saved in Grow-Link
 * (student, profile or contractor). Outbound texts may only go to known contacts.
 * Must be called from a server handler.
 */
export async function isKnownContact(phone: string): Promise<boolean> {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9) return false;
  const tail = digits.slice(-9);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const tables = ["students", "profiles", "student_profiles", "service_providers"] as const;
  for (const t of tables) {
    const { data } = await (supabaseAdmin as any)
      .from(t)
      .select("phone")
      .ilike("phone", `%${tail.slice(-4)}%`)
      .limit(200);
    for (const r of (data ?? []) as Array<{ phone: string | null }>) {
      const d = String(r.phone ?? "").replace(/\D/g, "");
      if (d.length >= 9 && d.slice(-9) === tail) return true;
    }
  }
  return false;
}
