import {
  buildProviderHtml,
  buildProviderSubject,
  buildProviderText,
  buildProviderWhatsapp,
  formatDue,
  type ProviderJobDetails,
} from "@/lib/provider-notification-content";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";
import { sendTwilioWhatsAppMessage } from "@/server/messaging/twilio.server";

/** Statuses that still count as "open" work for the assigned provider. */
const OPEN_STATUSES = ["open", "assigned", "in_progress", "awaiting_parts"] as const;

export type ReminderStage = "due_72h" | "due_24h" | "overdue";

const normalisePhone = (raw: string | null | undefined): string | null => {
  const digits = (raw ?? "").replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `+27${digits.slice(1)}`;
  if (digits.startsWith("27")) return `+${digits}`;
  return `+${digits}`;
};

const stageFor = (dueAt: string, now: Date): ReminderStage | null => {
  const hours = (new Date(dueAt).getTime() - now.getTime()) / 3_600_000;
  if (hours < 0) return "overdue";
  if (hours <= 24) return "due_24h";
  if (hours <= 72) return "due_72h";
  return null;
};

const stageLabel = (stage: ReminderStage, dueAt: string) => {
  if (stage === "overdue")
    return `This job is now OVERDUE (due ${formatDue(dueAt)}) and is still open.`;
  if (stage === "due_24h")
    return `Reminder: this job is due within 24 hours (${formatDue(dueAt)}) and is still open.`;
  return `Reminder: this job is due within 3 days (${formatDue(dueAt)}) and is still open.`;
};

export type ReminderRunResult = {
  scanned: number;
  reminded: number;
  skipped: number;
  details: Array<{
    requestId: string;
    stage: ReminderStage;
    email: boolean;
    whatsapp: boolean;
    reason?: string;
  }>;
};

/**
 * Finds open maintenance requests with an assigned provider whose due date is
 * approaching (or has passed) and sends the provider a reminder on each stage
 * exactly once (72h, 24h, overdue).
 */
export async function sendDueReminders(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  opts: { limit?: number; now?: Date } = {},
): Promise<ReminderRunResult> {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 50;
  const horizon = new Date(now.getTime() + 72 * 3_600_000).toISOString();

  const { data: rows, error } = await supabaseAdmin
    .from("maintenance_requests")
    .select(
      "id, title, description, category, priority, status, area_type, common_area, reporter_name, reporter_role, due_at, created_at, completion_token, assigned_provider_id, accommodations(name), rooms(room_number)",
    )
    .in("status", OPEN_STATUSES as unknown as string[])
    .not("assigned_provider_id", "is", null)
    .not("due_at", "is", null)
    .lte("due_at", horizon)
    .order("due_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);

  const result: ReminderRunResult = {
    scanned: rows?.length ?? 0,
    reminded: 0,
    skipped: 0,
    details: [],
  };
  if (!rows?.length) return result;

  const { data: branding } = await supabaseAdmin
    .from("notification_branding")
    .select("sender_name, sign_off, brand_color, contact_email, contact_phone, contact_site")
    .limit(1)
    .maybeSingle();

  const siteUrl = process.env["PUBLIC_SITE_URL"] || "https://grow-link.co.za";

  for (const raw of rows) {
    const request = raw as {
      id: string;
      title: string;
      description: string | null;
      category: string;
      priority: string;
      status: string;
      area_type: string | null;
      common_area: string | null;
      reporter_name: string | null;
      reporter_role: string | null;
      due_at: string;
      created_at: string | null;
      completion_token: string | null;
      assigned_provider_id: string;
      accommodations: { name: string } | null;
      rooms: { room_number: string } | null;
    };
    const stage = stageFor(request.due_at, now);
    if (!stage) {
      result.skipped += 1;
      continue;
    }

    const context = `maintenance:${request.id}:due_reminder:${stage}`;
    const { data: already } = await supabaseAdmin
      .from("message_log")
      .select("id")
      .eq("context", context)
      .limit(1);
    if (already?.length) {
      result.skipped += 1;
      continue;
    }

    const { data: provider } = await supabaseAdmin
      .from("service_providers")
      .select("id, name, contact_person, email, phone")
      .eq("id", request.assigned_provider_id)
      .maybeSingle();
    if (!provider) {
      result.skipped += 1;
      result.details.push({
        requestId: request.id,
        stage,
        email: false,
        whatsapp: false,
        reason: "provider_missing",
      });
      continue;
    }

    const details: ProviderJobDetails = {
      reference: request.id.slice(0, 8).toUpperCase(),
      title: request.title,
      description: request.description,
      category: request.category,
      priority: request.priority,
      status: request.status,
      building: request.accommodations?.name ?? null,
      roomOrArea: request.rooms?.room_number
        ? `Room ${request.rooms.room_number}`
        : (request.common_area ??
          (request.area_type ? request.area_type.replaceAll("_", " ") : null)),
      reporterName: request.reporter_name,
      reporterRole: request.reporter_role,
      loggedAt: request.created_at,
      dueAt: request.due_at,
      notes: stageLabel(stage, request.due_at),
      providerContact: provider.contact_person || provider.name || "there",
      senderName: branding?.sender_name ?? "Grow-Link Maintenance",
      signOff: branding?.sign_off ?? "Thanks,\nGrow-Link Maintenance",
      contactLines: [
        branding?.contact_email ? `Email: ${branding.contact_email}` : null,
        branding?.contact_phone ? `Phone: ${branding.contact_phone}` : null,
        branding?.contact_site ? `Web: ${branding.contact_site}` : null,
      ].filter(Boolean) as string[],
      completionUrl: request.completion_token
        ? `${siteUrl}/complete/${request.completion_token}`
        : null,
    };

    const prefix = stage === "overdue" ? "OVERDUE" : "Reminder";
    const subject = `${prefix}: ${buildProviderSubject(details)}`;
    const text = buildProviderText(details);
    const html = buildProviderHtml(details, branding?.brand_color ?? "#0f766e");
    const wa = `${prefix}\n\n${buildProviderWhatsapp(details)}`;

    const log = async (row: {
      channel: string;
      recipient: string;
      body: string;
      subject?: string | null;
      status: string;
      providerRef?: string | null;
      error?: string | null;
    }) => {
      await supabaseAdmin.from("message_log").insert({
        channel: row.channel,
        recipient: row.recipient,
        subject: row.subject ?? null,
        body: row.body,
        status: row.status,
        provider_ref: row.providerRef ?? null,
        error: row.error ? row.error.slice(0, 2000) : null,
        context,
      });
    };

    let emailSent = false;
    let waSent = false;

    const to = provider.email?.trim().toLowerCase() || null;
    if (to) {
      const from = process.env["MAINTENANCE_FROM_EMAIL"] || process.env["APPLICATION_FROM_EMAIL"];
      try {
        const { id } = from
          ? await sendEmail({ from, to: [to], subject, html, text })
          : await sendSesEmail({ to: [to], subject, text, html });
        await log({
          channel: "email",
          recipient: to,
          subject,
          body: text,
          status: "sent",
          providerRef: id,
        });
        emailSent = true;
      } catch (e) {
        const message = (e as Error).message;
        console.error(`Provider reminder email failed: ${message}`);
        await log({
          channel: "email",
          recipient: to,
          subject,
          body: text,
          status: "failed",
          error: message,
        });
      }
    }

    const phone = normalisePhone(provider.phone);
    if (phone) {
      try {
        const res = await sendTwilioWhatsAppMessage({ to: phone, body: wa });
        await log({
          channel: "whatsapp",
          recipient: phone,
          body: wa,
          status: "sent",
          providerRef: res?.sid ?? null,
        });
        waSent = true;
      } catch (err) {
        const message = (err as Error).message;
        if (/configuration is missing/.test(message)) {
          await log({
            channel: "whatsapp",
            recipient: phone,
            body: wa,
            status: "pending_channel",
            error: "channel_not_configured",
          });
        } else {
          console.error(`Provider reminder WhatsApp failed: ${message}`);
          await log({
            channel: "whatsapp",
            recipient: phone,
            body: wa,
            status: "failed",
            error: message,
          });
        }
      }
    }

    if (!to && !phone) {
      await log({
        channel: "email",
        recipient: "unknown",
        subject,
        body: text,
        status: "failed",
        error: "Provider has no email or phone on file",
      });
    }

    result.reminded += 1;
    result.details.push({ requestId: request.id, stage, email: emailSent, whatsapp: waSent });
  }

  return result;
}
