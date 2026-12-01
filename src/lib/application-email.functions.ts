import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import {
  validateApplicationStatusEmail,
  type ApplicationStatusEmailInput,
} from "@/lib/application-email-validation";
import { formatReason } from "@/lib/application-reasons";
import { buildApplicationEmail } from "@/lib/application-email-content";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

export type { ApplicationStatusEmailInput };

/**
 * Emails the applicant when their housing application changes status.
 * Callable only by staff roles that can move applications through the workflow.
 */
export const sendApplicationStatusEmail = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateApplicationStatusEmail)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: app, error } = await supabaseAdmin
      .from("applications")
      .select(
        "id, status, academic_year, reason_code, reason_detail, screening_notes, students(first_name, last_name, email, user_id), accommodations!applications_accommodation_id_fkey(name)",
      )
      .eq("id", data.applicationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!app) throw new Error("Application not found");

    const owner = (app as unknown as { students: { user_id: string | null } | null }).students?.user_id;
    if (owner !== userId) {
      const roleChecks = await Promise.all(
        (["super_admin", "manager", "campus_admin", "university_staff"] as const).map((r) =>
          supabase.rpc("has_role", { _user_id: userId, _role: r }),
        ),
      );
      if (!roleChecks.some((r) => r.data)) throw new Error("Forbidden");
    }

    const student = (app as unknown as {
      students: { first_name: string; last_name: string; email: string | null; user_id: string | null } | null;
      accommodations: { name: string } | null;
    }).students;
    const accommodation = (app as unknown as { accommodations: { name: string } | null }).accommodations;

    const to = student?.email?.trim().toLowerCase();
    if (!to) return { sent: false as const, reason: "no_email" as const };

    const studentName = [student?.first_name, student?.last_name].filter(Boolean).join(" ") || "there";
    const siteUrl = process.env.PUBLIC_SITE_URL || "https://campusnest-fintech-sa.lovable.app";

    const { subject, html, text } = buildApplicationEmail({
      status: data.status,
      studentName,
      accommodationName: accommodation?.name ?? null,
      academicYear: (app as { academic_year: number | null }).academic_year,
      reason: data.reason ?? formatReason(
        (app as { reason_code: string | null }).reason_code,
        (app as { reason_detail?: string | null }).reason_detail,
      ),
      notes: data.notes ?? null,
      portalUrl: `${siteUrl}/portal/housing`,
    });

    const log = async (status: string, extra: { providerRef?: string | null; error?: string | null }) => {
      await supabaseAdmin.from("message_log").insert({
        channel: "email",
        recipient: to,
        subject,
        body: text,
        status,
        context: `application:${data.applicationId}:${data.status}`,
        provider_ref: extra.providerRef ?? null,
        error: extra.error ? extra.error.slice(0, 2000) : null,
        user_id: student?.user_id ?? null,
      });
    };

    const from = process.env.APPLICATION_FROM_EMAIL || process.env.REPORT_FROM_EMAIL;

    try {
      const { id } = from
        ? await sendEmail({ from, to: [to], subject, html, text })
        : await sendSesEmail({ to: [to], subject, text, html });
      await log("sent", { providerRef: id });
      return { sent: true as const, to, id };
    } catch (e) {
      const message = (e as Error).message;
      console.error(`Application email failed: ${message}`);
      await log("failed", { error: message });
      return { sent: false as const, reason: "provider_error" as const };
    }
  });
