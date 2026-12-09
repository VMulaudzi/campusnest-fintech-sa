import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import {
  buildProviderHtml,
  buildProviderSubject,
  buildProviderText,
  buildProviderWhatsapp,
  buildCustomHtml,
  providerTemplateVars,
  renderProviderTemplateText,
  type ProviderJobDetails,
} from "@/lib/provider-notification-content";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";
import { sendTwilioWhatsAppMessage } from "@/server/messaging/twilio.server";

export type ProviderNotifyResult = {
  provider: string;
  email: { attempted: boolean; sent: boolean; to?: string; reason?: string };
  whatsapp: {
    attempted: boolean;
    sent: boolean;
    to?: string;
    reason?: string;
    fallbackUrl?: string;
  };
};

const normalisePhone = (raw: string | null | undefined): string | null => {
  const digits = (raw ?? "").replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `+27${digits.slice(1)}`;
  if (digits.startsWith("27")) return `+${digits}`;
  return `+${digits}`;
};

/**
 * Notifies the assigned service provider that a maintenance request was referred
 * to them, including the full job details and the due date.
 * Authorisation: the caller must be able to read the request under RLS.
 */
export const notifyAssignedProvider = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (d: { requestId: string; notes?: string; channels?: Array<"email" | "whatsapp"> }) => {
      if (!d?.requestId) throw new Error("Missing request id");
      return d;
    },
  )
  .handler(async ({ data, context }): Promise<ProviderNotifyResult> => {
    const { supabase, userId } = context;
    const { data: req, error } = await supabase
      .from("maintenance_requests")
      .select(
        "id, title, description, category, priority, status, area_type, common_area, reporter_name, reporter_role, due_at, created_at, completion_token, assigned_provider_id, accommodations(name, owner_user_id), rooms(room_number)",
      )
      .eq("id", data.requestId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!req) throw new Error("Maintenance request not found or not visible to you.");
    const request = req as unknown as {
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
      due_at: string | null;
      created_at: string | null;
      completion_token: string | null;
      assigned_provider_id: string | null;
      accommodations: { name: string; owner_user_id: string | null } | null;
      rooms: { room_number: string } | null;
    };
    if (!request.assigned_provider_id)
      throw new Error("This request has no assigned service provider yet.");

    const { data: provider, error: provErr } = await supabase
      .from("service_providers")
      .select("id, name, contact_person, email, phone")
      .eq("id", request.assigned_provider_id)
      .maybeSingle();
    if (provErr) throw new Error(provErr.message);
    if (!provider) throw new Error("Assigned provider not found.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Per-residence-owner wording + channel preferences (falls back to platform defaults).
    const ownerId = request.accommodations?.owner_user_id ?? null;
    const { data: prefsRow } = ownerId
      ? await supabaseAdmin
          .from("provider_notification_settings")
          .select(
            "sender_name, sign_off, email_subject_template, email_body_template, whatsapp_body_template, channels",
          )
          .eq("owner_user_id", ownerId)
          .maybeSingle()
      : { data: null };
    const prefs = (prefsRow ?? null) as {
      sender_name: string | null;
      sign_off: string | null;
      email_subject_template: string | null;
      email_body_template: string | null;
      whatsapp_body_template: string | null;
      channels: string[] | null;
    } | null;
    const prefChannels = (prefs?.channels ?? []).filter(
      (c): c is "email" | "whatsapp" => c === "email" || c === "whatsapp",
    );
    const channels = data.channels ?? (prefChannels.length ? prefChannels : ["email", "whatsapp"]);

    const { data: branding } = await supabase
      .from("notification_branding")
      .select("sender_name, sign_off, brand_color, contact_email, contact_phone, contact_site")
      .limit(1)
      .maybeSingle();

    const siteUrl = process.env["PUBLIC_SITE_URL"] || "https://campusnest-fintech-sa.lovable.app";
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
      notes: data.notes?.trim() || null,
      providerContact: provider.contact_person || provider.name || "there",
      senderName: prefs?.sender_name || branding?.sender_name || "Grow-Link Maintenance",
      signOff: prefs?.sign_off || branding?.sign_off || "Thanks,\nGrow-Link Maintenance",
      contactLines: [
        branding?.contact_email ? `Email: ${branding.contact_email}` : null,
        branding?.contact_phone ? `Phone: ${branding.contact_phone}` : null,
        branding?.contact_site ? `Web: ${branding.contact_site}` : null,
      ].filter(Boolean) as string[],
      completionUrl: request.completion_token
        ? `${siteUrl}/complete/${request.completion_token}`
        : null,
    };

    const tplVars = providerTemplateVars(details);
    const brandColor = branding?.brand_color ?? "#0f766e";
    const subject = prefs?.email_subject_template
      ? renderProviderTemplateText(prefs.email_subject_template, tplVars)
      : buildProviderSubject(details);
    const text = prefs?.email_body_template
      ? renderProviderTemplateText(prefs.email_body_template, tplVars)
      : buildProviderText(details);
    const html = prefs?.email_body_template
      ? buildCustomHtml(text, brandColor, details.contactLines)
      : buildProviderHtml(details, brandColor);
    const wa = prefs?.whatsapp_body_template
      ? renderProviderTemplateText(prefs.whatsapp_body_template, tplVars)
      : buildProviderWhatsapp(details);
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
        user_id: userId,
        channel: row.channel,
        recipient: row.recipient,
        subject: row.subject ?? null,
        body: row.body,
        status: row.status,
        provider_ref: row.providerRef ?? null,
        error: row.error ? row.error.slice(0, 2000) : null,
        context: `maintenance:${request.id}:provider_assigned`,
      });
    };

    const result: ProviderNotifyResult = {
      provider: provider.name,
      email: { attempted: false, sent: false },
      whatsapp: { attempted: false, sent: false },
    };

    // ---- Email (SES) ----
    const to = provider.email?.trim().toLowerCase() || null;
    if (channels.includes("email")) {
      result.email.attempted = true;
      result.email.to = to ?? undefined;
      const from = process.env["MAINTENANCE_FROM_EMAIL"] || process.env["APPLICATION_FROM_EMAIL"];
      if (!to) {
        result.email.reason = "This provider has no email address on file.";
      } else {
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
          result.email.sent = true;
        } catch (e) {
          const message = (e as Error).message;
          console.error(`Provider assignment email failed: ${message}`);
          await log({
            channel: "email",
            recipient: to,
            subject,
            body: text,
            status: "failed",
            error: message,
          });
          result.email.reason = "Email provider returned an error.";
        }
      }
    }

    // ---- WhatsApp (Twilio) ----
    const phone = normalisePhone(provider.phone);
    if (channels.includes("whatsapp")) {
      result.whatsapp.attempted = true;
      result.whatsapp.to = phone ?? undefined;
      if (!phone) {
        result.whatsapp.reason = "This provider has no phone number on file.";
      } else {
        try {
          const res = await sendTwilioWhatsAppMessage({ to: phone, body: wa });
          await log({
            channel: "whatsapp",
            recipient: phone,
            body: wa,
            status: "sent",
            providerRef: res?.sid ?? null,
          });
          result.whatsapp.sent = true;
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
            result.whatsapp.reason =
              "WhatsApp sending isn't connected yet — open the click-to-chat link to send it manually.";
          } else {
            console.error(`Provider assignment WhatsApp failed: ${message}`);
            await log({
              channel: "whatsapp",
              recipient: phone,
              body: wa,
              status: "failed",
              error: message,
            });
            result.whatsapp.reason = "WhatsApp provider returned an error.";
          }
          result.whatsapp.fallbackUrl = `https://wa.me/${phone.replace("+", "")}?text=${encodeURIComponent(wa)}`;
        }
      }
    }

    return result;
  });
