import { createServerFn } from "@tanstack/react-start";
import { escapeHtml } from "@/lib/html-escape";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";
import {
  validateCreateTeamMember,
  validateInviteTeamMember,
  type CreateTeamMemberInput,
  type InviteTeamMemberInput,
} from "@/lib/provider-team";

export type { CreateTeamMemberInput, InviteTeamMemberInput };

type Ctx = {
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }>;
  };
  userId: string;
  claims?: { email?: string } | null;
};

/**
 * Only an approved main accommodation provider may add users to their team.
 * Portfolio admins are allowed through so support can fix a provider's team.
 */
async function assertMainProvider(context: Ctx) {
  const { supabase, userId } = context;
  const [{ data: isSuper }, { data: isProvider }, { data: verified }] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "accommodation_provider" }),
    supabase.rpc("partner_is_verified", { _user_id: userId }),
  ]);
  if (isSuper === true) return;
  if (isProvider !== true)
    throw new Error("Only accommodation providers can manage a provider team.");
  if (verified !== true) {
    throw new Error(
      "Your provider account must be approved by Grow-Link before you can add users.",
    );
  }
}

function siteUrl(): string {
  return (
    process.env.APP_BASE_URL ||
    process.env.PUBLIC_SITE_URL ||
    "https://campusnest-fintech-sa.lovable.app"
  ).replace(/\/$/, "");
}

/** Best-effort branded email. Never throws — a failed email must not undo the invite. */
async function sendTeamEmail(args: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const from = process.env.APPLICATION_FROM_EMAIL || process.env.REPORT_FROM_EMAIL;
  try {
    if (from) {
      await sendEmail({ from, to: [args.to], subject: args.subject, html: args.html });
    } else {
      await sendSesEmail({ to: [args.to], subject: args.subject, text: "", html: args.html });
    }
    return true;
  } catch (e) {
    console.error("Provider team email failed:", (e as Error).message);
    return false;
  }
}

function shell(body: string): string {
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a">
    <h2 style="margin:0 0 12px">Grow-Link residence team</h2>${body}
    <p style="font-size:12px;color:#64748b">You are receiving this because a Grow-Link accommodation provider added you to their team.</p>
  </div>`;
}

/**
 * Invites a team member by email. The person keeps their own login and is
 * scoped to the inviting provider's buildings at the chosen access level.
 */
export const inviteProviderTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateInviteTeamMember)
  .handler(async ({ data, context }) => {
    await assertMainProvider(context as unknown as Ctx);
    const { userId } = context;
    const email = data.email.trim().toLowerCase();
    {
      const { enforceRateLimit, PROVIDER_TEAM_RATE_LIMIT } =
        await import("@/lib/rate-limit.server");
      await enforceRateLimit({
        scope: "provider_team_invite",
        actorUserId: userId,
        subject: email,
        ...PROVIDER_TEAM_RATE_LIMIT,
      });
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Retire any earlier invite for this address in this team.
    await supabaseAdmin
      .from("provider_team_members")
      .update({ status: "revoked" })
      .eq("owner_user_id", userId)
      .neq("status", "revoked")
      .ilike("email", email);

    // Link an existing account straight away; otherwise wait for signup.
    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", email)
      .maybeSingle();
    const memberUserId = (existing?.id as string | undefined) ?? null;

    const { data: row, error } = await supabaseAdmin
      .from("provider_team_members")
      .insert({
        owner_user_id: userId,
        member_user_id: memberUserId,
        email,
        full_name: data.fullName ?? null,
        access_level: data.accessLevel,
        status: memberUserId ? "active" : "invited",
        accepted_at: memberUserId ? new Date().toISOString() : null,
        invited_by: userId,
      })
      .select("id, status")
      .single();
    if (error) throw new Error(error.message);

    if (memberUserId) {
      await supabaseAdmin
        .from("user_roles")
        .upsert(
          { user_id: memberUserId, role: "accommodation_provider" },
          { onConflict: "user_id,role" },
        );
    }

    let actionLink: string | null = null;
    if (!memberUserId) {
      const redirectTo = `${siteUrl()}/auth`;
      const invite = await supabaseAdmin.auth.admin.generateLink({
        type: "invite",
        email,
        options: { redirectTo },
      });
      actionLink = invite.error ? null : (invite.data.properties?.action_link ?? null);
    }

    const emailed = await sendTeamEmail({
      to: email,
      subject: "You have been added to a Grow-Link residence team",
      html: shell(
        `<p>You now have <strong>${escapeHtml(data.accessLevel)}</strong> access to this provider's residences on Grow-Link.</p>
         ${data.note ? `<p style="color:#475569">${escapeHtml(data.note)}</p>` : ""}
         <p><a href="${actionLink ?? `${siteUrl()}/auth`}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#166534;color:#fff;text-decoration:none">Open Grow-Link</a></p>`,
      ),
    });

    return {
      id: row.id as string,
      email,
      status: row.status as string,
      linkedExistingAccount: Boolean(memberUserId),
      actionLink,
      emailed,
    };
  });

/**
 * Creates the login directly with a temporary password, for staff without a
 * reliable inbox. The person must change the password at first sign-in.
 */
export const createProviderTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateCreateTeamMember)
  .handler(async ({ data, context }) => {
    await assertMainProvider(context as unknown as Ctx);
    const { userId } = context;
    const email = data.email.trim().toLowerCase();
    {
      const { enforceRateLimit, PROVIDER_TEAM_RATE_LIMIT } =
        await import("@/lib/rate-limit.server");
      await enforceRateLimit({
        scope: "provider_team_create",
        actorUserId: userId,
        subject: email,
        ...PROVIDER_TEAM_RATE_LIMIT,
      });
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let memberUserId: string | null = null;
    const created = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.fullName ?? null,
        role_requested: "accommodation_provider",
        must_change_password: true,
      },
    });
    if (created.error) {
      // SECURITY: never reset or set the password of an account that already
      // exists — that would let a provider take over any user (including an
      // admin) by guessing their email. Existing accounts must go through the
      // invite flow (inviteProviderTeamMember), which only emails a link.
      const msg = (created.error.message || "").toLowerCase();
      const alreadyExists =
        created.error.status === 422 ||
        msg.includes("already been registered") ||
        msg.includes("already registered") ||
        msg.includes("already exists");
      if (alreadyExists) {
        throw new Error(
          "An account already exists for this email address. Use the invite option instead — we cannot set a password for an existing account.",
        );
      }
      throw new Error(created.error.message || "Could not create the login for this team member.");
    }

    memberUserId = created.data.user?.id ?? null;
    if (!memberUserId) throw new Error("Could not create the login for this team member.");

    await supabaseAdmin
      .from("user_roles")
      .upsert(
        { user_id: memberUserId, role: "accommodation_provider" },
        { onConflict: "user_id,role" },
      );

    await supabaseAdmin
      .from("provider_team_members")
      .update({ status: "revoked" })
      .eq("owner_user_id", userId)
      .neq("status", "revoked")
      .ilike("email", email);

    const { data: row, error } = await supabaseAdmin
      .from("provider_team_members")
      .insert({
        owner_user_id: userId,
        member_user_id: memberUserId,
        email,
        full_name: data.fullName ?? null,
        access_level: data.accessLevel,
        status: "active",
        accepted_at: new Date().toISOString(),
        invited_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const emailed = await sendTeamEmail({
      to: email,
      subject: "Your Grow-Link residence team login",
      html: shell(
        `<p>A login has been created for you with <strong>${escapeHtml(data.accessLevel)}</strong> access to this provider's residences.</p>
         <p>Email: <strong>${email}</strong><br/>Temporary password: <strong>${data.password}</strong></p>
         <p>You will be asked to choose a new password the first time you sign in.</p>
         <p><a href="${siteUrl()}/auth" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#166534;color:#fff;text-decoration:none">Sign in</a></p>`,
      ),
    });

    return { id: row.id as string, email, userId: memberUserId, emailed };
  });
