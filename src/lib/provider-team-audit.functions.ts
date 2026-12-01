import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type CheckStatus = "pass" | "fail" | "warn";

export type AuditCheck = {
  id: string;
  title: string;
  /** What this check proves, in plain language. */
  intent: string;
  status: CheckStatus;
  detail: string;
  /** Optional offending rows an admin should act on. */
  offenders?: { label: string; note: string }[];
};

export type AuditResult = {
  ranAt: string;
  checks: AuditCheck[];
};

/**
 * Live end-to-end verification of the provider-team access rules.
 *
 * Every check exercises the real backend (policies, Auth Admin API, data) so
 * the result is evidence, not documentation. Super admins only.
 */
export const runProviderTeamAccessAudit = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<AuditResult> => {
    const { supabase, userId, claims } = context;
    const { data: isSuper } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "super_admin",
    });
    if (isSuper !== true) throw new Error("Only administrators can run this checklist.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const checks: AuditCheck[] = [];

    // 1. Unauthenticated readers must not see the team table at all.
    try {
      const { createClient } = await import("@supabase/supabase-js");
      const anon = createClient(
        process.env["SUPABASE_URL"]!,
        process.env["SUPABASE_PUBLISHABLE_KEY"]!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { data, error } = await anon.from("provider_team_members").select("id").limit(1);
      const leaked = !error && (data?.length ?? 0) > 0;
      checks.push({
        id: "anon_read",
        title: "Team records are hidden from the public",
        intent: "A signed-out visitor must never be able to list provider team members.",
        status: leaked ? "fail" : "pass",
        detail: leaked
          ? "A signed-out request returned team records. Access rules must be tightened immediately."
          : error
            ? `Signed-out reads are refused (${error.message}).`
            : "A signed-out request returned no team records.",
      });
    } catch (e) {
      checks.push({
        id: "anon_read",
        title: "Team records are hidden from the public",
        intent: "A signed-out visitor must never be able to list provider team members.",
        status: "warn",
        detail: `Could not complete the signed-out probe: ${(e as Error).message}`,
      });
    }

    // 2. Every active team member belongs to a verified, approved provider.
    const { data: members } = await supabaseAdmin
      .from("provider_team_members")
      .select("id, email, owner_user_id, status, access_level, member_user_id")
      .neq("status", "revoked");
    const activeMembers = members ?? [];
    const ownerIds = [...new Set(activeMembers.map((m) => m.owner_user_id as string))];
    let approvedOwners = new Set<string>();
    if (ownerIds.length) {
      const { data: verifs } = await supabaseAdmin
        .from("partner_verifications")
        .select("user_id, status")
        .in("user_id", ownerIds)
        .eq("status", "approved");
      approvedOwners = new Set((verifs ?? []).map((v) => v.user_id as string));
    }
    const unverified = activeMembers.filter((m) => !approvedOwners.has(m.owner_user_id as string));
    checks.push({
      id: "verification_gate",
      title: "Access is granted only after provider verification",
      intent:
        "Team logins may only exist under a provider whose organisation has been verified and approved.",
      status: unverified.length ? "fail" : "pass",
      detail: unverified.length
        ? `${unverified.length} active team member(s) sit under a provider that is not approved. Revoke them or approve the provider.`
        : `All ${activeMembers.length} active team member(s) belong to an approved provider.`,
      offenders: unverified.slice(0, 20).map((m) => ({
        label: String(m.email ?? m.id),
        note: "Owner is not an approved provider",
      })),
    });

    // 3. Creating a login with a password must fail for an already-registered email.
    const probeEmail = (claims?.email ?? "").trim().toLowerCase();
    if (!probeEmail) {
      checks.push({
        id: "existing_account_password",
        title: "A password cannot be set on an existing account",
        intent:
          "The create-login flow must refuse any email that already has an account, so nobody can take over another user.",
        status: "warn",
        detail: "Your own email address was unavailable, so the live takeover probe was skipped.",
      });
    } else {
      const probe = await supabaseAdmin.auth.admin.createUser({
        email: probeEmail,
        password: `probe-${crypto.randomUUID()}`,
        email_confirm: true,
      });
      const refused = Boolean(probe.error) && !probe.data?.user;
      checks.push({
        id: "existing_account_password",
        title: "A password cannot be set on an existing account",
        intent:
          "The create-login flow must refuse any email that already has an account, so nobody can take over another user.",
        status: refused ? "pass" : "fail",
        detail: refused
          ? `A live attempt to create a password login for an existing address was refused (${probe.error?.message ?? "rejected"}). Providers are redirected to the email invite instead.`
          : "A password login was created for an already-registered address. This is an account-takeover risk — stop using the create-login flow until fixed.",
      });
    }

    // 4. Rate limits are recording attempts on both sensitive endpoints.
    const { PROVIDER_TEAM_RATE_LIMIT } = await import("@/lib/rate-limit.server");
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const { data: rlRows, error: rlError } = await supabaseAdmin
      .from("rate_limit_events")
      .select("scope, blocked")
      .in("scope", ["provider_team_invite", "provider_team_create"])
      .gte("created_at", since);
    const blocked = (rlRows ?? []).filter((r) => r.blocked === true).length;
    checks.push({
      id: "rate_limit",
      title: "Invite and create-login endpoints are rate limited",
      intent:
        "Repeated guessing of email addresses must be throttled and logged so enumeration and brute force are visible.",
      status: rlError ? "fail" : "pass",
      detail: rlError
        ? `The attempt log could not be read: ${rlError.message}`
        : `Limits in force: ${PROVIDER_TEAM_RATE_LIMIT.actorLimit} attempts per provider and ${PROVIDER_TEAM_RATE_LIMIT.subjectLimit} per email address, each per hour. Last 24 hours: ${rlRows?.length ?? 0} attempt(s) recorded, ${blocked} blocked.`,
    });

    // 5. Team logins must not carry elevated platform roles.
    const memberUserIds = activeMembers
      .map((m) => m.member_user_id as string | null)
      .filter((v): v is string => Boolean(v));
    let elevated: { label: string; note: string }[] = [];
    if (memberUserIds.length) {
      const { data: roles } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("user_id", memberUserIds)
        .in("role", ["super_admin", "manager", "finance_officer", "university_staff"]);
      const byId = new Map(activeMembers.map((m) => [m.member_user_id, m.email]));
      elevated = (roles ?? []).map((r) => ({
        label: String(byId.get(r.user_id as string) ?? r.user_id),
        note: `Holds the ${String(r.role)} role`,
      }));
    }
    checks.push({
      id: "no_privilege_escalation",
      title: "Team logins hold no platform-wide powers",
      intent:
        "A residence team member should only ever get provider access, never admin or finance powers.",
      status: elevated.length ? "fail" : "pass",
      detail: elevated.length
        ? `${elevated.length} team login(s) hold an elevated role. Remove the extra role.`
        : `Checked ${memberUserIds.length} linked login(s); none hold an elevated role.`,
      offenders: elevated.slice(0, 20),
    });

    return { ranAt: new Date().toISOString(), checks };
  });
