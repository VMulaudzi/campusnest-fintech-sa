/**
 * Server-side dispatcher for Grow-Link Thrive risk-alert notifications.
 *
 * Honours each recipient's per-event settings (`thrive_notification_prefs`):
 * in-portal notice, email, SMS and any custom wording they saved.
 */
import { sendEmail as sendSesEmailAdapter } from "@/server/email/ses.server";
import { sendTwilioMessage } from "@/server/messaging/twilio.server";
import {
  THRIVE_EVENTS,
  defaultThrivePref,
  renderThriveTemplate,
  type ThriveEventType,
  type ThriveNotificationPref,
} from "@/lib/thrive-notifications";

export type ThriveRecipient = {
  userId: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  link?: string;
  /** Contacts with no account (escalation list) always get email/SMS. */
  forceChannels?: boolean;
};

export type ThriveVars = Record<string, string>;

async function loadPref(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  userId: string | null,
  event: ThriveEventType,
): Promise<ThriveNotificationPref> {
  if (!userId) return defaultThrivePref(event);
  const { data } = await db
    .from("thrive_notification_prefs")
    .select(
      "event_type, email, sms, in_portal, email_subject_template, email_body_template, sms_body_template",
    )
    .eq("user_id", userId)
    .eq("event_type", event)
    .maybeSingle();
  return (data as ThriveNotificationPref) ?? defaultThrivePref(event);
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
    console.error("thrive notify email error", err);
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
    console.error("thrive notify sms error", err);
    return false;
  }
}

/**
 * Notify one recipient about a Thrive alert event across the channels they
 * chose. Returns how many messages were actually delivered.
 */
export async function notifyThriveEvent(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  event: ThriveEventType,
  recipient: ThriveRecipient,
  vars: ThriveVars,
): Promise<number> {
  const def = THRIVE_EVENTS.find((e) => e.value === event);
  if (!def) return 0;
  const pref = recipient.forceChannels
    ? { ...defaultThrivePref(event), email: true, sms: true, in_portal: false }
    : await loadPref(db, recipient.userId, event);

  const tokens: Record<string, string> = { recipient_name: recipient.name, ...vars };
  const subject = renderThriveTemplate(pref.email_subject_template || def.defaults.subject, tokens);
  const body = renderThriveTemplate(pref.email_body_template || def.defaults.body, tokens);
  let sent = 0;

  if (pref.in_portal && recipient.userId) {
    const { error } = await db.from("notifications").insert({
      user_id: recipient.userId,
      title: subject,
      body,
      category: "thrive",
      event_type: event,
      link: recipient.link ?? "/admin/thrive-alerts",
    });
    if (!error) sent += 1;
  }

  if (pref.email && recipient.email) {
    if (await sendEmail(recipient.email, subject, body)) sent += 1;
  }

  if (pref.sms && recipient.phone) {
    const smsBody = renderThriveTemplate(pref.sms_body_template || def.defaults.sms, tokens);
    if (await sendSms(recipient.phone, smsBody)) sent += 1;
  }

  return sent;
}
