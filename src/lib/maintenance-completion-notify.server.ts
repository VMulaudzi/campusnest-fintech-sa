/**
 * Server-only helper: notifies the student and the person who reported a
 * maintenance request that the job was marked Completed, including the
 * technician name, notes, final cost and the completion photos.
 */

import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

export type CompletionNotifyResult = {
  request: string;
  recipients: Array<{ to: string; role: "student" | "reporter"; sent: boolean; reason?: string }>;
  photos: number;
  inApp: number;
};

type RequestRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  category: string;
  priority: string;
  area_type: string | null;
  common_area: string | null;
  provider_notes: string | null;
  completed_by_name: string | null;
  final_cost: number | string | null;
  completed_at: string | null;
  photo_paths: string[] | null;
  reporter_name: string | null;
  reporter_contact: string | null;
  student_id: string | null;
  accommodations: { name: string } | null;
  rooms: { room_number: string } | null;
  students: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    user_id: string | null;
  } | null;
};

const money = (v: number | string | null) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return `R ${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const isEmail = (s: string | null | undefined) =>
  !!s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export async function sendMaintenanceCompletionNotice(opts: {
  requestId?: string;
  token?: string;
  actorUserId?: string | null;
}): Promise<CompletionNotifyResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const select =
    "id, title, description, status, category, priority, area_type, common_area, provider_notes, completed_by_name, final_cost, completed_at, photo_paths, reporter_name, reporter_contact, student_id, accommodations(name), rooms(room_number), students(first_name, last_name, email, user_id)";

  let query = supabaseAdmin.from("maintenance_requests").select(select);
  query = opts.token
    ? query.eq("completion_token", opts.token)
    : query.eq("id", opts.requestId ?? "");
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Maintenance request not found.");
  const req = data as unknown as RequestRow;
  if (req.status !== "completed") throw new Error("This job is not marked as completed yet.");

  // ---- Completion photos (signed links, valid for 14 days) ----
  const paths = (req.photo_paths ?? []).slice(-8);
  const photoUrls: string[] = [];
  for (const p of paths) {
    const { data: signed } = await supabaseAdmin.storage
      .from("maintenance-photos")
      .createSignedUrl(p, 60 * 60 * 24 * 14);
    if (signed?.signedUrl) photoUrls.push(signed.signedUrl);
  }

  const reference = req.id.slice(0, 8).toUpperCase();
  const building = req.accommodations?.name ?? "your residence";
  const place = req.rooms?.room_number
    ? `Room ${req.rooms.room_number}`
    : (req.common_area ?? (req.area_type ? req.area_type.replaceAll("_", " ") : "Common area"));
  const technician = req.completed_by_name?.trim() || "the assigned technician";
  const notes = req.provider_notes?.trim() || "No additional notes were left.";
  const cost = money(req.final_cost);
  const completedAt = req.completed_at
    ? new Date(req.completed_at).toLocaleString("en-ZA")
    : "just now";
  const siteUrl = process.env["PUBLIC_SITE_URL"] || "https://campusnest-fintech-sa.lovable.app";

  const subject = `Completed: ${req.title} (${reference})`;
  const textLines = [
    `Good news — your maintenance request has been completed.`,
    ``,
    `Reference: ${reference}`,
    `Job: ${req.title}`,
    `Where: ${building} — ${place}`,
    `Completed by: ${technician}`,
    `Completed on: ${completedAt}`,
    cost ? `Final cost: ${cost}` : null,
    ``,
    `Technician notes:`,
    notes,
    ``,
    photoUrls.length
      ? `Completion photos (${photoUrls.length}):`
      : `No completion photos were attached.`,
    ...photoUrls,
    ``,
    `View the full history: ${siteUrl}/portal/maintenance`,
  ].filter((l) => l !== null) as string[];
  const text = textLines.join("\n");

  const brand = "#0f766e";
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <div style="max-width:620px;margin:0 auto;padding:24px">
    <div style="background:${brand};color:#ffffff;padding:18px 22px;border-radius:12px 12px 0 0">
      <div style="font-size:13px;opacity:.85">Grow-Link Maintenance</div>
      <div style="font-size:20px;font-weight:bold">Job completed — ${esc(req.title)}</div>
    </div>
    <div style="background:#ffffff;padding:22px;border-radius:0 0 12px 12px">
      <p style="margin:0 0 14px">Good news — the maintenance request you reported has been marked as completed.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${[
          ["Reference", reference],
          ["Where", `${building} — ${place}`],
          ["Completed by", technician],
          ["Completed on", completedAt],
          ...(cost ? [["Final cost", cost]] : []),
        ]
          .map(
            ([k, v]) =>
              `<tr><td style="padding:6px 0;color:#6b7280;width:150px">${esc(k as string)}</td><td style="padding:6px 0;font-weight:bold">${esc(v as string)}</td></tr>`,
          )
          .join("")}
      </table>
      <h3 style="margin:20px 0 6px;font-size:15px">Technician notes</h3>
      <p style="margin:0;white-space:pre-wrap;background:#f3f4f6;padding:12px;border-radius:8px">${esc(notes)}</p>
      ${
        photoUrls.length
          ? `<h3 style="margin:20px 0 8px;font-size:15px">Completion photos</h3><div>${photoUrls
              .map(
                (u) =>
                  `<a href="${u}" style="display:inline-block;margin:0 8px 8px 0"><img src="${u}" width="150" height="110" style="width:150px;height:110px;object-fit:cover;border-radius:8px;border:1px solid #e5e7eb" alt="Completion photo"/></a>`,
              )
              .join(
                "",
              )}</div><p style="font-size:12px;color:#6b7280;margin:4px 0 0">Photo links stay active for 14 days.</p>`
          : `<p style="font-size:13px;color:#6b7280;margin-top:18px">No completion photos were attached to this job.</p>`
      }
      <p style="margin:22px 0 0"><a href="${siteUrl}/portal/maintenance" style="background:${brand};color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px;display:inline-block">View my maintenance history</a></p>
    </div>
  </div></body></html>`;

  // ---- Recipients: the student on the job + the person who reported it ----
  const recipients: Array<{ to: string; role: "student" | "reporter" }> = [];
  const studentEmail = req.students?.email?.trim().toLowerCase() ?? null;
  if (isEmail(studentEmail)) recipients.push({ to: studentEmail as string, role: "student" });
  const reporterEmail = req.reporter_contact?.trim().toLowerCase() ?? null;
  if (isEmail(reporterEmail) && reporterEmail !== studentEmail)
    recipients.push({ to: reporterEmail as string, role: "reporter" });

  const results: CompletionNotifyResult["recipients"] = [];
  const from = process.env["MAINTENANCE_FROM_EMAIL"] || process.env["APPLICATION_FROM_EMAIL"];

  for (const r of recipients) {
    const log = async (status: string, providerRef: string | null, err: string | null) => {
      await supabaseAdmin.from("message_log").insert({
        user_id: opts.actorUserId ?? null,
        channel: "email",
        recipient: r.to,
        subject,
        body: text,
        status,
        provider_ref: providerRef,
        error: err ? err.slice(0, 2000) : null,
        context: `maintenance:${req.id}:completed_${r.role}`,
      });
    };
    try {
      const { id } = from
        ? await sendEmail({ from, to: [r.to], subject, html, text })
        : await sendSesEmail({ to: [r.to], subject, text, html });
      await log("sent", id, null);
      results.push({ ...r, sent: true });
    } catch (e) {
      const message = (e as Error).message;
      console.error(`Completion email failed: ${message}`);
      await log("failed", null, message);
      results.push({ ...r, sent: false, reason: "Email provider returned an error." });
    }
  }

  // ---- In-app notification with the same detail ----
  const userIds = new Set<string>();
  if (req.students?.user_id) userIds.add(req.students.user_id);
  if (isEmail(reporterEmail)) {
    const { data: authUser } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
    const match = authUser?.users?.find((u) => (u.email ?? "").toLowerCase() === reporterEmail);
    if (match?.id) userIds.add(match.id);
  }
  const inAppBody = [
    `${technician} completed “${req.title}” at ${building} — ${place}.`,
    cost ? `Final cost: ${cost}.` : null,
    `Notes: ${notes}`,
    photoUrls.length
      ? `${photoUrls.length} completion photo${photoUrls.length === 1 ? "" : "s"} attached.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  if (userIds.size) {
    await supabaseAdmin.from("notifications").insert(
      [...userIds].map((uid) => ({
        user_id: uid,
        category: "maintenance",
        event_type: "maint_completed_detail",
        title: `Completed: ${req.title}`,
        body: inAppBody,
        link: "/portal/maintenance",
        metadata: {
          request_id: req.id,
          technician,
          final_cost: req.final_cost,
          photos: photoUrls,
        },
      })),
    );
  }

  return { request: req.id, recipients: results, photos: photoUrls.length, inApp: userIds.size };
}
