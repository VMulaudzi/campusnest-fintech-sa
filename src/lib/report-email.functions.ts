import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { validateTestReportInput, type SendTestReportInput } from "@/lib/report-email-validation";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

export type { SendTestReportInput };

/**
 * Sends a one-time test copy of an analytics report to a single address.
 * Restricted to super admins and managers; never callable anonymously.
 */
export const sendTestReportEmail = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateTestReportInput)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [admin, manager] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "manager" }),
    ]);
    if (!admin.data && !manager.data) throw new Error("Forbidden");
    // Test copies may only go to the signed-in user's own address.
    const own = String((context as any).claims?.email ?? "").trim().toLowerCase();
    if (!own || own !== data.to) throw new Error("Test reports can only be sent to your own email address.");

    const from = process.env.REPORT_FROM_EMAIL;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: run } = await supabaseAdmin
      .from("analytics_report_runs")
      .insert({
        report_key: "opportunity-analytics",
        frequency: "manual",
        trigger_source: "test",
        period_label: data.subject,
        status: "running",
        recipient_count: 1,
        subject: data.subject,
        triggered_by: userId,
        triggered_by_email: (context.claims as { email?: string } | null)?.email ?? null,
      })
      .select("id")
      .single();

    const finish = async (
      status: "sent" | "failed",
      extra: { providerRef?: string | null; error?: string | null },
    ) => {
      if (!run?.id) return;
      const now = new Date().toISOString();
      await supabaseAdmin.from("analytics_report_deliveries").insert({
        run_id: run.id,
        email: data.to,
        frequency: "manual",
        status,
        provider_ref: extra.providerRef ?? null,
        error: extra.error ?? null,
        sent_at: status === "sent" ? now : null,
      });
      await supabaseAdmin
        .from("analytics_report_runs")
        .update({
          status: status === "sent" ? "completed" : "failed",
          sent_count: status === "sent" ? 1 : 0,
          failed_count: status === "sent" ? 0 : 1,
          error: extra.error ?? null,
          finished_at: now,
        })
        .eq("id", run.id);
    };

    if (data.csv) {
      // The SES adapter sends text/html only; there is no attachment path.
      const message = "CSV attachments aren't supported by the email provider yet — send the test without a CSV.";
      await finish("failed", { error: message });
      throw new Error(message);
    }

    try {
      const { id } = from
        ? await sendEmail({
            from,
            to: [data.to],
            subject: data.subject,
            ...(data.text ? { text: data.text } : {}),
            html: data.html,
          })
        : await sendSesEmail({
            to: [data.to],
            subject: data.subject,
            text: data.text ?? "",
            html: data.html,
          });
      await finish("sent", { providerRef: id });
      return { sent: true as const, id, to: data.to };
    } catch (e) {
      const message = `Email provider rejected the send: ${(e as Error).message}`;
      console.error(`Report test send failed: ${message}`);
      await finish("failed", { error: message.slice(0, 2000) });
      throw new Error(message);
    }
  });
