import { createServerFn } from "@tanstack/react-start";
import { escapeHtml } from "@/lib/html-escape";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { sendSesEmail } from "@/server/email/ses.server";

type Ctx = {
  supabase: {
    rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown }>;
  };
  userId: string;
};

export type UniversityRole = "university_staff" | "campus_admin" | "alumni_officer";

export type CreateUniversityAccountInput = {
  universityId: string;
  fullName: string;
  email: string;
  role: UniversityRole;
  departments: string[];
};

const ALL_DEPARTMENTS = ["housing", "finance", "facilities", "student_success"];

function siteUrl(): string {
  return (
    process.env['APP_BASE_URL'] ||
    process.env['PUBLIC_SITE_URL'] ||
    "https://campusnest-fintech-sa.lovable.app"
  ).replace(/\/$/, "");
}

/** Best-effort branded email. Never throws — a failed email must not undo the action. */
async function sendMail(args: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    await sendSesEmail({ to: [args.to], subject: args.subject, text: "", html: args.html });
    return true;
  } catch {
    return false;
  }
}

const UUID = /^[0-9a-f-]{36}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateCreate(input: CreateUniversityAccountInput): CreateUniversityAccountInput {
  const universityId = String(input?.universityId ?? "").trim();
  const fullName = String(input?.fullName ?? "").trim();
  const email = String(input?.email ?? "").trim().toLowerCase();
  const role: UniversityRole =
    input?.role === "campus_admin" ? "campus_admin" : input?.role === "alumni_officer" ? "alumni_officer" : "university_staff";
  if (!UUID.test(universityId)) throw new Error("Choose an institution.");
  if (fullName.length < 2) throw new Error("Enter the person's full name.");
  if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
  const departments = Array.from(new Set((Array.isArray(input?.departments) ? input.departments : []).map(String)))
    .filter((d) => ALL_DEPARTMENTS.includes(d));
  if (departments.length === 0) throw new Error("Choose at least one department.");
  return { universityId, fullName, email, role, departments };
}

/** The caller must be a Grow-Link admin or already manage this institution. */
async function assertCanManage(context: Ctx, universityId: string) {
  const { supabase, userId } = context;
  const { data: isSuper } = await supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" });
  if (isSuper === true) return;
  const { data: canManage } = await supabase.rpc("can_manage_university", { _university_id: universityId });
  if (canManage !== true) throw new Error("You cannot manage accounts for this institution.");
}

/** Create (or link) an institution admin login, scope it to the institution and email them. */
export const createUniversityAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateCreate)
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    await assertCanManage(ctx, data.universityId);
    // Staff may only grant departments they belong to; Grow-Link admins may grant any.
    const [{ data: isSuper }, { data: isGlAdmin }, { data: own }] = await Promise.all([
      ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "super_admin" }),
      ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "grow_link_admin" }),
      ctx.supabase.rpc("my_staff_departments"),
    ]);
    if (isSuper !== true && isGlAdmin !== true) {
      const mine = Array.isArray(own) ? (own as string[]) : [];
      const extra = data.departments.filter((d) => !mine.includes(d));
      if (extra.length) throw new Error("You can only give access to your own department(s).");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let userId: string | null = null;
    let invited = false;
    const created = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      redirectTo: `${siteUrl()}/reset-password`,
      data: { full_name: data.fullName, role_requested: data.role },
    });
    if (created.error) {
      const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const match = list?.users?.find((u) => (u.email ?? "").toLowerCase() === data.email);
      if (!match) throw new Error(created.error.message || "Could not create the login.");
      userId = match.id;
    } else {
      userId = created.data.user?.id ?? null;
      invited = true;
    }
    if (!userId) throw new Error("Could not create the login.");

    await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: data.role }, { onConflict: "user_id,role" });

    const { error: assignError } = await supabaseAdmin
      .from("staff_university_assignments")
      .upsert(
        { user_id: userId, university_id: data.universityId, assigned_by: ctx.userId, departments: data.departments },
        { onConflict: "user_id" },
      );
    if (assignError) throw new Error(assignError.message);

    await supabaseAdmin
      .from("profiles")
      .upsert(
        { id: userId, full_name: data.fullName, email: data.email, university_id: data.universityId },
        { onConflict: "id" },
      );

    const { data: uni } = await supabaseAdmin
      .from("universities")
      .select("name")
      .eq("id", data.universityId)
      .maybeSingle();

    // One-time sign-in link (valid 24 hours). Falls back to a magic link when the
    // address already has an account, and to the plain sign-in page if neither works.
    let signInUrl = `${siteUrl()}/auth`;
    const inviteLink = await supabaseAdmin.auth.admin.generateLink({
      type: "invite",
      email: data.email,
      options: { redirectTo: `${siteUrl()}/reset-password` },
    });
    if (inviteLink.error || !inviteLink.data?.properties?.action_link) {
      const magic = await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email: data.email,
        options: { redirectTo: `${siteUrl()}/reset-password` },
      });
      if (magic.data?.properties?.action_link) signInUrl = magic.data.properties.action_link;
    } else {
      signInUrl = inviteLink.data.properties.action_link;
    }

    const what =
      data.role === "alumni_officer"
        ? `the Grow-Link Graduate &amp; Alumni Office for <strong>${escapeHtml(uni?.name ?? "your institution")}</strong>. You can manage graduate records and partners, message alumni about events and opportunities, and match mentors with students. Next time, sign in at ${siteUrl()}/alumni-office-auth.`
        : `the Grow-Link university portal for <strong>${escapeHtml(uni?.name ?? "your institution")}</strong>. You can add residences on your campuses, review student housing applications, and monitor accreditation and student issues.`;
    const emailed = await sendMail({
      to: data.email,
      subject: `Your Grow-Link account for ${uni?.name ?? "your institution"}`,
      html: `<p>Hi ${escapeHtml(data.fullName)},</p>
        <p>You now have access to ${what}</p>
        <p><a href="${signInUrl}">Set your password and sign in</a></p>
        <p style="color:#666">This link can only be used once and expires 24 hours after it was sent.
        If it has expired, ask your Grow-Link contact to send a new one.</p>`,
    });

    return { userId, invited, emailed };
  });

/** Email a password reset link to an institution account. */
export const sendUniversityAccountReset = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { universityId: string; email: string }) => {
    const universityId = String(input?.universityId ?? "").trim();
    const email = String(input?.email ?? "").trim().toLowerCase();
    if (!UUID.test(universityId)) throw new Error("Choose an institution.");
    if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
    return { universityId, email };
  })
  .handler(async ({ data, context }) => {
    await assertCanManage(context as unknown as Ctx, data.universityId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: data.email,
      options: { redirectTo: `${siteUrl()}/reset-password` },
    });
    if (error) throw new Error(error.message);
    const url = link?.properties?.action_link;
    if (!url) throw new Error("Could not create a reset link.");

    const emailed = await sendMail({
      to: data.email,
      subject: "Reset your Grow-Link password",
      html: `<p>Use the link below to set a new password for your Grow-Link account.</p>
        <p><a href="${url}">Set a new password</a></p>
        <p>If you did not expect this, you can ignore this email.</p>`,
    });

    return { emailed, link: emailed ? null : url };
  });

/** List the logins scoped to an institution. */
export const listUniversityAccounts = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { universityId: string }) => {
    const universityId = String(input?.universityId ?? "").trim();
    if (!UUID.test(universityId)) throw new Error("Choose an institution.");
    return { universityId };
  })
  .handler(async ({ data, context }) => {
    await assertCanManage(context as unknown as Ctx, data.universityId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: rows, error } = await supabaseAdmin
      .from("staff_university_assignments")
      .select("user_id, created_at, departments")
      .eq("university_id", data.universityId);
    if (error) throw new Error(error.message);

    const ids = (rows ?? []).map((r) => r.user_id as string);
    if (ids.length === 0) return [] as {
      userId: string;
      fullName: string | null;
      email: string | null;
      roles: string[];
      departments: string[];
      since: string;
    }[];

    const [{ data: profiles }, { data: roles }] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, full_name, email").in("id", ids),
      supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", ids),
    ]);

    return ids.map((id) => {
      const p = (profiles ?? []).find((x) => x.id === id);
      return {
        userId: id,
        fullName: (p?.full_name as string | null) ?? null,
        email: (p?.email as string | null) ?? null,
        roles: (roles ?? []).filter((r) => r.user_id === id).map((r) => String(r.role)),
        departments: ((rows ?? []).find((r) => r.user_id === id)?.departments as string[] | null) ?? [],
        since: String((rows ?? []).find((r) => r.user_id === id)?.created_at ?? ""),
      };
    });
  });
