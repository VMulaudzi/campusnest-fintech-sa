import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { sendSesEmail } from "@/server/email/ses.server";
import { KIND_LABELS, monthLabel } from "@/lib/reseller-statement";

export type StatementEmailInput = { resellerId: string; month: string };

/** Validates `{ resellerId, month }` where month is `YYYY-MM`. */
export function validateStatementEmail(input: StatementEmailInput): StatementEmailInput {
  const resellerId = String(input?.resellerId ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(resellerId)) throw new Error("Pick a reseller.");
  const month = String(input?.month ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Pick a statement month.");
  return { resellerId, month };
}

type Ctx = {
  supabase: { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown }> };
  userId: string;
};

async function assertAdmin(context: Ctx) {
  for (const role of ["super_admin", "manager"]) {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (data === true) return;
  }
  throw new Error("Only Grow-Link administrators can manage resellers.");
}

function zar(cents: number): string {
  return new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(
    (cents ?? 0) / 100,
  );
}

async function sendMail(args: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    await sendSesEmail({ to: [args.to], subject: args.subject, text: "", html: args.html });
    return true;
  } catch {
    return false;
  }
}

/** Emails a reseller their commission statement for the given month. */
export const emailResellerStatement = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateStatementEmail)
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: reseller, error: rErr } = await supabaseAdmin
      .from("resellers")
      .select("id, full_name, email, commission_rate")
      .eq("id", data.resellerId)
      .single();
    if (rErr) throw new Error(rErr.message);
    if (!reseller.email) throw new Error("This reseller has no email address on file.");

    const [year, month] = data.month.split("-").map(Number);
    const from = new Date(Date.UTC(year, month - 1, 1)).toISOString();
    const to = new Date(Date.UTC(year, month, 1)).toISOString();

    const { data: rows, error } = await supabaseAdmin
      .from("reseller_commissions")
      .select("kind, gross_cents, amount_cents, rate, status, created_at")
      .eq("reseller_id", data.resellerId)
      .gte("created_at", from)
      .lt("created_at", to)
      .neq("status", "cancelled");
    if (error) throw new Error(error.message);

    const grouped = new Map<string, { count: number; gross: number; amount: number; rate: number }>();
    for (const row of rows ?? []) {
      const key = row.kind ?? "adjustment";
      const g = grouped.get(key) ?? { count: 0, gross: 0, amount: 0, rate: Number(row.rate ?? 0) };
      g.count += 1;
      g.gross += row.gross_cents ?? 0;
      g.amount += row.amount_cents ?? 0;
      grouped.set(key, g);
    }
    const totalGross = [...grouped.values()].reduce((s, g) => s + g.gross, 0);
    const totalAmount = [...grouped.values()].reduce((s, g) => s + g.amount, 0);
    const label = monthLabel(data.month);

    if (!grouped.size) {
      const emptySent = await sendMail({
        to: reseller.email,
        subject: `Grow-Link statement — ${label}`,
        html: `<p>Hi ${reseller.full_name},</p><p>No commission was recorded for ${label}. Your next statement will follow at the end of the month.</p>`,
      });
      return { emailed: emptySent, lines: 0, totalCents: 0, to: reseller.email as string };
    }

    const body = [...grouped.entries()]
      .map(
        ([kind, g]) =>
          `<tr><td>${KIND_LABELS[kind] ?? kind.replaceAll("_", " ")}</td><td align="right">${g.count}</td><td align="right">${zar(g.gross)}</td><td align="right">${Math.round((g.rate || Number(reseller.commission_rate) || 0) * 100)}%</td><td align="right">${zar(g.amount)}</td></tr>`,
      )
      .join("");

    const emailed = await sendMail({
      to: reseller.email,
      subject: `Grow-Link statement — ${label}`,
      html: `<p>Hi ${reseller.full_name},</p>
        <p>Here is your Grow-Link commission statement for <strong>${label}</strong>.</p>
        <table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">
          <thead><tr><th align="left">Earning type</th><th align="right">Items</th><th align="right">Charged</th><th align="right">Your share</th><th align="right">Commission</th></tr></thead>
          <tbody>${body}</tbody>
          <tfoot><tr><td><strong>Total</strong></td><td align="right"><strong>${rows?.length ?? 0}</strong></td><td align="right"><strong>${zar(totalGross)}</strong></td><td></td><td align="right"><strong>${zar(totalAmount)}</strong></td></tr></tfoot>
        </table>
        <p>Sign in to your reseller portal for the full breakdown and payout status.</p>`,
    });

    return {
      emailed,
      lines: grouped.size,
      totalCents: totalAmount,
      to: reseller.email as string,
    };
  });
