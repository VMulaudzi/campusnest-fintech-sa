import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { normalisePhone } from "@/lib/messaging.functions";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";
import { sendTwilioWhatsAppMessage } from "@/server/messaging/twilio.server";

export type ResidentBroadcastInput = {
  accommodationId: string;
  /** Empty / omitted = every active resident in the building. */
  studentIds?: string[];
  subject: string;
  body: string;
  channels: { portal: boolean; email: boolean; whatsapp: boolean };
};

export type ResidentBroadcastResult = {
  recipients: number;
  portal: number;
  email: { sent: number; failed: number; skipped: number };
  whatsapp: { sent: number; failed: number; skipped: number; links: Array<{ name: string; url: string }> };
  notice?: string;
};

function validate(d: ResidentBroadcastInput): ResidentBroadcastInput {
  if (!d.accommodationId) throw new Error("Pick a residence.");
  const subject = (d.subject ?? "").trim();
  const body = (d.body ?? "").trim();
  if (subject.length < 2 || subject.length > 150) throw new Error("Subject must be 2–150 characters.");
  if (body.length < 2 || body.length > 2000) throw new Error("Message must be 2–2000 characters.");
  if (!d.channels || (!d.channels.portal && !d.channels.email && !d.channels.whatsapp)) {
    throw new Error("Pick at least one channel.");
  }
  const ids = (d.studentIds ?? []).filter((s) => typeof s === "string" && s.length > 0).slice(0, 500);
  return { accommodationId: d.accommodationId, studentIds: ids, subject, body, channels: d.channels };
}

/**
 * Landlord/provider broadcast: portal notice + bulk email + bulk WhatsApp to
 * residents of one building (all of them, or a hand-picked subset).
 * Building access is enforced by RLS on the caller's own Supabase client.
 */
export const sendResidentBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }): Promise<ResidentBroadcastResult> => {
    const { supabase, userId } = context;

    // RLS decides whether this user may touch the building at all.
    const { data: acc, error: accErr } = await supabase
      .from("accommodations")
      .select("id, name")
      .eq("id", data.accommodationId)
      .maybeSingle();
    if (accErr) throw new Error(accErr.message);
    if (!acc) throw new Error("You do not have access to this residence.");

    const { data: allocations, error: allocErr } = await supabase
      .from("allocations")
      .select("student_id, students(id, first_name, last_name, email, phone, user_id), rooms!inner(accommodation_id)")
      .eq("rooms.accommodation_id", data.accommodationId)
      .eq("status", "active");
    if (allocErr) throw new Error(allocErr.message);

    type Row = {
      students: {
        id: string;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        phone: string | null;
        user_id: string | null;
      } | null;
    };

    const wanted = new Set(data.studentIds ?? []);
    const byId = new Map<string, NonNullable<Row["students"]>>();
    for (const row of (allocations ?? []) as unknown as Row[]) {
      const s = row.students;
      if (!s) continue;
      if (wanted.size > 0 && !wanted.has(s.id)) continue;
      byId.set(s.id, s);
    }
    const students = [...byId.values()];
    if (students.length === 0) throw new Error("No active residents matched this selection.");

    const single = wanted.size === 1 && students.length === 1;
    const nameOf = (s: NonNullable<Row["students"]>) =>
      [s.first_name, s.last_name].filter(Boolean).join(" ").trim() || "Resident";

    const result: ResidentBroadcastResult = {
      recipients: students.length,
      portal: 0,
      email: { sent: 0, failed: 0, skipped: 0 },
      whatsapp: { sent: 0, failed: 0, skipped: 0, links: [] },
    };

    // 1. Portal notice
    if (data.channels.portal) {
      type NoticeRow = {
        accommodation_id: string;
        student_id: string | null;
        audience: string;
        subject: string;
        body: string;
        sender_user_id: string;
      };
      const rows: NoticeRow[] = single
        ? [{
            accommodation_id: data.accommodationId,
            student_id: students[0]!.id,
            audience: "student",
            subject: data.subject,
            body: data.body,
            sender_user_id: userId,
          }]
        : wanted.size > 0
          ? students.map((s) => ({
              accommodation_id: data.accommodationId,
              student_id: s.id,
              audience: "student",
              subject: data.subject,
              body: data.body,
              sender_user_id: userId,
            }))
          : [{
              accommodation_id: data.accommodationId,
              student_id: null,
              audience: "building",
              subject: data.subject,
              body: data.body,
              sender_user_id: userId,
            }];
      const { error } = await supabase.from("resident_messages").insert(rows);
      if (error) throw new Error(error.message);
      result.portal = wanted.size > 0 ? rows.length : students.length;
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const logs: Array<Record<string, unknown>> = [];

    // 2. Bulk email (SES)
    if (data.channels.email) {
      const from =
        process.env["APPLICATION_FROM_EMAIL"] ||
        process.env["REPORT_FROM_EMAIL"];
      const siteUrl = process.env["PUBLIC_SITE_URL"] || "https://campusnest-fintech-sa.lovable.app";

      for (const s of students) {
        const to = s.email?.trim().toLowerCase();
        if (!to) {
          result.email.skipped += 1;
          continue;
        }
        const html = `<div style="font-family:system-ui,Segoe UI,sans-serif;line-height:1.6;color:#0f172a">
  <p>Hi ${nameOf(s)},</p>
  <p style="white-space:pre-wrap">${data.body.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c] as string))}</p>
  <p style="color:#475569;font-size:13px">${acc.name} · <a href="${siteUrl}/portal">Open your student portal</a></p>
</div>`;
        try {
          const { id } = from
            ? await sendEmail({ from, to: [to], subject: data.subject, html, text: data.body })
            : await sendSesEmail({ to: [to], subject: data.subject, text: data.body, html });
          result.email.sent += 1;
          logs.push({
            channel: "email", recipient: to, subject: data.subject, body: data.body, status: "sent",
            context: `resident_broadcast:${data.accommodationId}`, provider_ref: id ?? null, user_id: s.user_id,
          });
        } catch (e) {
          result.email.failed += 1;
          logs.push({
            channel: "email", recipient: to, subject: data.subject, body: data.body, status: "failed",
            context: `resident_broadcast:${data.accommodationId}`,
            error: (e as Error).message.slice(0, 2000), user_id: s.user_id,
          });
        }
      }
    }

    // 3. Bulk WhatsApp (Twilio, click-to-chat fallback)
    if (data.channels.whatsapp) {
      const text = `${data.subject}\n\n${data.body}`;

      for (const s of students) {
        const to = normalisePhone(s.phone ?? "");
        if (!to) {
          result.whatsapp.skipped += 1;
          continue;
        }
        try {
          const res = await sendTwilioWhatsAppMessage({ to, body: text });
          result.whatsapp.sent += 1;
          logs.push({
            channel: "whatsapp", recipient: to, subject: data.subject, body: text, status: "sent",
            context: `resident_broadcast:${data.accommodationId}`, provider_ref: res?.sid ?? null, user_id: s.user_id,
          });
        } catch (e) {
          const message = (e as Error).message;
          if (/configuration is missing/.test(message)) {
            result.whatsapp.links.push({
              name: nameOf(s),
              url: `https://wa.me/${to.replace("+", "")}?text=${encodeURIComponent(text)}`,
            });
            logs.push({
              channel: "whatsapp", recipient: to, subject: data.subject, body: text, status: "pending_channel",
              context: `resident_broadcast:${data.accommodationId}`, user_id: s.user_id,
            });
            continue;
          }
          result.whatsapp.failed += 1;
          logs.push({
            channel: "whatsapp", recipient: to, subject: data.subject, body: text, status: "failed",
            context: `resident_broadcast:${data.accommodationId}`,
            error: message.slice(0, 2000), user_id: s.user_id,
          });
        }
      }
    }

    if (logs.length > 0) {
      const { error } = await supabaseAdmin.from("message_log").insert(logs as never);
      if (error) console.error(`Resident broadcast log insert failed: ${error.message}`);
    }

    if (data.channels.whatsapp && result.whatsapp.links.length > 0) {
      result.notice =
        "WhatsApp sending is not connected yet — click-to-chat links were prepared so you can send them from your own WhatsApp.";
    }

    return result;
  });
