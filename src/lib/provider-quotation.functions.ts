import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import {
  buildQuotationEmail,
  feeForStudents,
  formatDate,
  makeQuoteNumber,
} from "@/lib/provider-quotation";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

export type SendProviderQuotationInput = {
  applicationId: string;
  students?: number;
  monthlyFee?: number;
  notes?: string | null;
  /** When true the application is moved to approved before the quotation is sent. */
  approve?: boolean;
};

function validate(input: unknown): SendProviderQuotationInput {
  const d = input as SendProviderQuotationInput;
  if (!d || typeof d.applicationId !== "string" || d.applicationId.length < 10) {
    throw new Error("A valid application id is required");
  }
  if (d.students != null && (!Number.isFinite(d.students) || d.students < 0 || d.students > 100000)) {
    throw new Error("Student capacity is out of range");
  }
  if (d.monthlyFee != null && (!Number.isFinite(d.monthlyFee) || d.monthlyFee < 0 || d.monthlyFee > 1000000)) {
    throw new Error("Fee is out of range");
  }
  return {
    applicationId: d.applicationId,
    students: d.students ?? undefined,
    monthlyFee: d.monthlyFee ?? undefined,
    notes: typeof d.notes === "string" ? d.notes.slice(0, 1000) : null,
    approve: !!d.approve,
  };
}

async function assertReviewer(context: { supabase: any; userId: string }) {
  const roleChecks = await Promise.all(
    (["super_admin", "manager", "campus_admin", "finance_officer"] as const).map((r) =>
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: r }),
    ),
  );
  if (!roleChecks.some((r) => r.data)) throw new Error("Forbidden");
}

/** Approve a provider application without sending any email or requiring payment. */
export const approveProviderApplication = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { applicationId: string; monthlyFee?: number | null }) => {
    const d = input as { applicationId: string; monthlyFee?: number | null };
    if (!d || typeof d.applicationId !== "string" || d.applicationId.length < 10) {
      throw new Error("A valid application id is required");
    }
    return { applicationId: d.applicationId, monthlyFee: d.monthlyFee ?? null };
  })
  .handler(async ({ data, context }) => {
    await assertReviewer(context as any);
    // Final approval of provider applications is limited to Grow-Link staff, not campus admins.
    const staff = await Promise.all(
      (["super_admin", "manager", "finance_officer"] as const).map((r) =>
        (context as any).supabase.rpc("has_role", { _user_id: (context as any).userId, _role: r }),
      ),
    );
    if (!staff.some((r: any) => r.data)) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    const fee = data.monthlyFee != null && Number.isFinite(data.monthlyFee) ? data.monthlyFee : null;
    const { error } = await supabaseAdmin
      .from("provider_applications")
      .update({
        status: "approved",
        reviewed_at: now.toISOString(),
        reviewed_by: context.userId,
        ...(fee != null ? { agreed_fee_per_student: fee } : {}),
      })
      .eq("id", data.applicationId);
    if (error) throw new Error(error.message);
    return { approved: true as const };
  });

/** Approves a provider application (optional) and emails the Grow-Link quotation. */
export const sendProviderQuotation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const roleChecks = await Promise.all(
      (["super_admin", "manager", "campus_admin", "finance_officer"] as const).map((r) =>
        supabase.rpc("has_role", { _user_id: userId, _role: r }),
      ),
    );
    if (!roleChecks.some((r) => r.data)) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: app, error } = await supabaseAdmin
      .from("provider_applications")
      .select(
        "id, company_name, property_name, contact_person, contact_email, total_rooms, agreed_fee_per_student, status, user_id",
      )
      .eq("id", data.applicationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!app) throw new Error("Application not found");

    const students = data.students ?? app.total_rooms ?? 0;
    const monthlyFee = data.monthlyFee ?? feeForStudents(students);

    const now = new Date();
    const validUntil = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const siteUrl = process.env.PUBLIC_SITE_URL || "https://campusnest-fintech-sa.lovable.app";

    const { subject, html, text } = buildQuotationEmail({
      quoteNumber: makeQuoteNumber(app.id, now),
      companyName: app.company_name,
      propertyName: app.property_name,
      contactPerson: app.contact_person,
      students,
      monthlyFee,
      issuedOn: formatDate(now),
      validUntil: formatDate(validUntil),
      portalUrl: `${siteUrl}/start`,
      notes: data.notes ?? null,
    });

    // Record the approval + quoted fee before sending so the record is never lost.
    const { error: upErr } = await supabaseAdmin
      .from("provider_applications")
      .update({
        agreed_fee_per_student: monthlyFee,
        ...(data.approve
          ? { status: "approved", reviewed_at: now.toISOString(), reviewed_by: userId }
          : {}),
      })
      .eq("id", app.id);
    if (upErr) throw new Error(upErr.message);

    const to = app.contact_email?.trim().toLowerCase();

    const log = async (status: string, extra: { providerRef?: string | null; error?: string | null }) => {
      await supabaseAdmin.from("message_log").insert({
        channel: "email",
        recipient: to ?? "unknown",
        subject,
        body: text,
        status,
        context: `provider_quotation:${app.id}`,
        provider_ref: extra.providerRef ?? null,
        error: extra.error ? extra.error.slice(0, 2000) : null,
        user_id: app.user_id ?? null,
      });
    };

    if (!to) {
      await log("failed", { error: "No contact email on the application." });
      return { sent: false as const, reason: "no_email" as const, monthlyFee };
    }

    const from = process.env.APPLICATION_FROM_EMAIL || process.env.REPORT_FROM_EMAIL;

    try {
      const { id } = from
        ? await sendEmail({ from, to: [to], subject, html, text })
        : await sendSesEmail({ to: [to], subject, text, html });
      await log("sent", { providerRef: id });
      return { sent: true as const, to, id: id ?? null, monthlyFee };
    } catch (e) {
      const message = (e as Error).message;
      console.error(`Provider quotation email failed: ${message}`);
      await log("failed", { error: message });
      return { sent: false as const, reason: "provider_error" as const, monthlyFee };
    }
  });
