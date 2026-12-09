import { createServerFn } from "@tanstack/react-start";
import { sendEmail } from "@/server/email/ses.server";
import { escapeHtml } from "@/lib/html-escape";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import {
  validateCreateInvite,
  validateInviteId,
  type CreateInviteInput,
} from "@/lib/admin-invites";

export type { CreateInviteInput };

type RoleChecker = {
  rpc: (
    fn: "has_role",
    args: { _user_id: string; _role: "super_admin" },
  ) => PromiseLike<{ data: unknown }>;
};

async function assertSuperAdmin(supabase: RoleChecker, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" });
  if (!data) throw new Error("Only super admins can manage admin invitations.");
}

/**
 * Creates (or refreshes) an admin invitation and returns a one-time signup link.
 * The invited roles are granted automatically when the person completes signup.
 */
export const createAdminInvite = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateCreateInvite)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertSuperAdmin(supabase, userId);

    const email = data.email.trim().toLowerCase();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Retire any earlier pending invite for this address so the newest link wins.
    await supabaseAdmin
      .from("admin_invitations")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("status", "pending")
      .ilike("email", email);

    const siteUrl = process.env.PUBLIC_SITE_URL || "https://campusnest-fintech-sa.lovable.app";
    const redirectTo = `${siteUrl}/auth`;

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("admin_invitations")
      .insert({
        email,
        roles: data.roles,
        preset_key: data.presetKey ?? null,
        note: data.note ?? null,
        invited_by: userId,
        invited_email: context.claims?.email ?? null,
      })
      .select("id, email, roles, expires_at")
      .single();
    if (insertError) throw new Error(insertError.message);

    // One-time signup link from Supabase Auth. Falls back to a magic link when
    // the address already has an account.
    let actionLink: string | null = null;
    let linkError: string | null = null;
    const invite = await supabaseAdmin.auth.admin.generateLink({
      type: "invite",
      email,
      options: { redirectTo },
    });
    if (invite.error) {
      const magic = await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: { redirectTo },
      });
      if (magic.error) linkError = invite.error.message;
      else actionLink = magic.data.properties?.action_link ?? null;
    } else {
      actionLink = invite.data.properties?.action_link ?? null;
    }

    let emailed = false;
    const from = process.env.APPLICATION_FROM_EMAIL || process.env.REPORT_FROM_EMAIL;
    if (actionLink && from) {
      const subject = "You've been invited to the Grow-Link admin console";
      const html = `
        <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a">
          <h2 style="margin:0 0 12px">Grow-Link admin invitation</h2>
          <p>You have been invited to the Grow-Link console with access: <strong>${data.roles.join(", ")}</strong>.</p>
          ${data.note ? `<p style="color:#475569">${escapeHtml(data.note)}</p>` : ""}
          <p><a href="${actionLink}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#166534;color:#fff;text-decoration:none">Accept invitation</a></p>
          <p style="font-size:12px;color:#64748b">This is a one-time link and expires in 14 days. If you did not expect this invitation you can ignore this email.</p>
        </div>`;
      try {
        await sendEmail({ from, to: [email], subject, html });
        emailed = true;
      } catch (e) {
        console.error(`Admin invite email failed: ${(e as Error).message}`);
      }
    }

    return {
      id: inserted.id as string,
      email,
      roles: data.roles,
      expiresAt: inserted.expires_at as string,
      actionLink,
      linkError,
      emailed,
    };
  });

/** Revokes a pending invitation so its link can no longer grant roles. */
export const revokeAdminInvite = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateInviteId)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertSuperAdmin(supabase, userId);

    const { error } = await supabase
      .from("admin_invitations")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("status", "pending");
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
