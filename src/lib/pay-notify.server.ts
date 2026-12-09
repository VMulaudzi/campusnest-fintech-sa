/**
 * Server-side dispatcher for Grow-Link Pay notifications.
 *
 * Honours each recipient's per-event notification settings
 * (`pay_notification_prefs`): in-portal notice, email, SMS, plus any custom
 * wording they saved. Falls back to the platform defaults.
 */
import { sendEmail as sendSesEmailAdapter } from "@/server/email/ses.server";
import { sendTwilioMessage } from "@/server/messaging/twilio.server";
import {
  PAY_EVENTS,
  defaultPayPref,
  renderPayTemplate,
  type PayEventType,
  type PayNotificationPref,
} from "@/lib/pay-notification-prefs";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

export type PayNotifyRecipient = {
  userId: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  link?: string;
};

export type PayNotifyVars = {
  student_name: string;
  merchant_name: string;
  amount: string;
  period: string;
  reference: string;
  status: string;
  category: string;
  /** Escrow-specific tokens (escrow submission and approval events). */
  escrow_account?: string;
  decision?: string;
  notes?: string;
};

async function loadPref(
  db: SupabaseClient<Database>,
  userId: string | null,
  event: PayEventType,
): Promise<PayNotificationPref> {
  if (!userId) return defaultPayPref(event);
  const { data, error } = await db
    .from("pay_notification_prefs")
    .select(
      "event_type, email, sms, in_portal, email_subject_template, email_body_template, sms_body_template",
    )
    .eq("user_id", userId)
    .eq("event_type", event)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return defaultPayPref(event);
  return {
    event_type: event,
    email: data.email,
    sms: data.sms,
    in_portal: data.in_portal,
    email_subject_template: data.email_subject_template,
    email_body_template: data.email_body_template,
    sms_body_template: data.sms_body_template,
  };
}

async function sendEmail(to: string, subject: string, text: string) {
  try {
    await sendSesEmailAdapter({
      to: [to],
      subject,
      text,
      html: `<pre style="font-family:inherit;white-space:pre-wrap">${text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")}</pre>`,
    });
    return true;
  } catch (err) {
    console.error("pay notify email error", err);
    return false;
  }
}

function normalisePhone(raw: string): string | null {
  const digits = (raw ?? "").replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `+27${digits.slice(1)}`;
  if (digits.startsWith("27")) return `+${digits}`;
  return `+${digits}`;
}

async function sendSms(to: string, body: string) {
  const number = normalisePhone(to);
  if (!number) return false;
  try {
    const res = await sendTwilioMessage({ to: number, body: body.slice(0, 600) });
    return Boolean(res?.sid);
  } catch (err) {
    console.error("pay notify sms error", err);
    return false;
  }
}

/**
 * Notify one recipient about a Grow-Link Pay event across the channels they
 * chose. Returns the number of messages actually delivered.
 */
export async function notifyPayEvent(
  db: SupabaseClient<Database>,
  event: PayEventType,
  recipient: PayNotifyRecipient,
  vars: PayNotifyVars,
  fallbackPortalBody?: string,
): Promise<number> {
  const def = PAY_EVENTS.find((e) => e.value === event);
  if (!def) return 0;
  const pref = await loadPref(db, recipient.userId, event);
  const tokens: Record<string, string> = { recipient_name: recipient.name };
  for (const [k, v] of Object.entries(vars)) if (typeof v === "string") tokens[k] = v;
  let sent = 0;

  if (pref.in_portal && recipient.userId) {
    // Only the service role may create notifications; callers may pass a user-scoped client.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("notifications").insert({
      user_id: recipient.userId,
      title: renderPayTemplate(pref.email_subject_template || def.defaults.subject, tokens),
      body:
        fallbackPortalBody ??
        renderPayTemplate(pref.email_body_template || def.defaults.body, tokens),
      category: "payment",
      event_type: event,
      link: recipient.link ?? "/portal/pay",
    });
    if (error) console.error("pay notify in-portal failed", error.message);
    else sent += 1;
  }

  if (pref.email && recipient.email) {
    const ok = await sendEmail(
      recipient.email,
      renderPayTemplate(pref.email_subject_template || def.defaults.subject, tokens),
      renderPayTemplate(pref.email_body_template || def.defaults.body, tokens),
    );
    if (ok) sent += 1;
  }

  if (pref.sms && recipient.phone) {
    const ok = await sendSms(
      recipient.phone,
      renderPayTemplate(pref.sms_body_template || def.defaults.sms, tokens),
    );
    if (ok) sent += 1;
  }

  return sent;
}
