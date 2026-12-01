import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { normalisePhone, isKnownContact } from "@/lib/messaging.functions";
import { sendTwilioWhatsAppMessage } from "@/server/messaging/twilio.server";

export type SendWhatsappInput = {
  /** Existing conversation, or a phone number to start a new one. */
  threadId?: string;
  phone?: string;
  studentId?: string;
  accommodationId?: string;
  displayName?: string;
  body: string;
};

export type SendWhatsappResult = {
  threadId: string;
  messageId: string;
  balance: number;
};

function validate(d: SendWhatsappInput): SendWhatsappInput {
  const body = (d.body ?? "").trim();
  if (body.length < 1 || body.length > 1500) throw new Error("Message must be 1–1500 characters.");
  if (!d.threadId && !d.phone) throw new Error("Pick a conversation or enter a phone number.");
  return {
    threadId: d.threadId || undefined,
    phone: d.phone || undefined,
    studentId: d.studentId || undefined,
    accommodationId: d.accommodationId || undefined,
    displayName: (d.displayName ?? "").trim().slice(0, 120) || undefined,
    body,
  };
}

/**
 * Landlord → student WhatsApp message. One credit per outgoing message; the
 * credit is only spent once Twilio accepts the message.
 */
export const sendWhatsappMessage = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }): Promise<SendWhatsappResult> => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Resolve / create the conversation (RLS scopes threads to the owner).
    let thread: { id: string; phone: string } | null = null;

    if (data.threadId) {
      const { data: row, error } = await supabase
        .from("whatsapp_threads")
        .select("id, phone")
        .eq("id", data.threadId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) throw new Error("Conversation not found.");
      thread = row as { id: string; phone: string };
    } else {
      const phone = normalisePhone(data.phone ?? "");
      if (!phone) throw new Error("That phone number does not look right. Use the format 0821234567.");
      const { data: existing } = await supabase
        .from("whatsapp_threads")
        .select("id, phone")
        .eq("owner_user_id", userId)
        .eq("phone", phone)
        .maybeSingle();
      if (existing) {
        thread = existing as { id: string; phone: string };
      } else {
        if (!(await isKnownContact(phone))) {
          throw new Error("You can only start a WhatsApp chat with a number saved in Grow-Link.");
        }
        const { data: created, error: createErr } = await supabase
          .from("whatsapp_threads")
          .insert({
            owner_user_id: userId,
            phone,
            display_name: data.displayName ?? null,
            student_id: data.studentId ?? null,
            accommodation_id: data.accommodationId ?? null,
          } as never)
          .select("id, phone")
          .single();
        if (createErr) throw new Error(createErr.message);
        thread = created as { id: string; phone: string };
      }
    }

    // 2. Credit check before spending anything at the provider.
    const { data: wallet } = await supabaseAdmin
      .from("whatsapp_credit_wallets")
      .select("balance")
      .eq("owner_user_id", userId)
      .maybeSingle();
    const balance = Number((wallet as { balance?: number } | null)?.balance ?? 0);
    if (balance < 1) {
      throw new Error("You have no WhatsApp credits left. Buy a credit bundle to keep messaging.");
    }

    // 3. Send through the Twilio adapter (it adds the whatsapp: prefixes itself).
    const hasTwilio = Boolean(
      process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM,
    );
    if (!hasTwilio) {
      throw new Error("WhatsApp sending is not connected yet. Ask Grow-Link support to enable it.");
    }

    let providerRef: string | null = null;
    try {
      try {
        const sent = await sendTwilioWhatsAppMessage({ to: thread.phone, body: data.body });
        providerRef = sent.sid ?? null;
      } catch (e) {
        console.error(`WhatsApp send failed: ${(e as Error).message}`);
        await supabaseAdmin.from("whatsapp_messages").insert({
          thread_id: thread.id,
          direction: "outbound",
          body: data.body,
          status: "failed",
          error: (e as Error).message.slice(0, 2000),
          sender_user_id: userId,
        } as never);
        throw new Error("WhatsApp did not accept that message. No credit was used.");
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("WhatsApp did not accept")) throw e;
      throw new Error("Could not reach WhatsApp right now. Please try again.");
    }

    // 4. Spend the credit and record the message.
    const { data: remaining, error: creditErr } = await supabaseAdmin.rpc("consume_whatsapp_credits", {
      _user: userId,
      _amount: 1,
    } as never);
    if (creditErr) console.error("WhatsApp credit deduction failed", creditErr);

    const nowIso = new Date().toISOString();
    const { data: message, error: msgErr } = await supabaseAdmin
      .from("whatsapp_messages")
      .insert({
        thread_id: thread.id,
        direction: "outbound",
        body: data.body,
        status: "sent",
        provider_ref: providerRef,
        credits_used: 1,
        sender_user_id: userId,
      } as never)
      .select("id")
      .single();
    if (msgErr) throw new Error(msgErr.message);

    await supabaseAdmin
      .from("whatsapp_threads")
      .update({
        last_message_at: nowIso,
        last_message_preview: data.body.slice(0, 160),
        last_direction: "outbound",
        updated_at: nowIso,
      } as never)
      .eq("id", thread.id);

    await supabaseAdmin.from("message_log").insert({
      channel: "whatsapp",
      recipient: thread.phone,
      subject: "WhatsApp chat",
      body: data.body,
      status: "sent",
      context: `whatsapp_chat:${thread.id}`,
      provider_ref: providerRef,
    } as never);

    return {
      threadId: thread.id,
      messageId: (message as { id: string }).id,
      balance: typeof remaining === "number" ? remaining : Math.max(0, balance - 1),
    };
  });

/** Mark a conversation as read for the landlord viewing it. */
export const markWhatsappThreadRead = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { threadId: string }) => {
    if (!d?.threadId) throw new Error("Missing conversation.");
    return { threadId: d.threadId };
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("whatsapp_threads")
      .update({ unread_count: 0 } as never)
      .eq("id", data.threadId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
