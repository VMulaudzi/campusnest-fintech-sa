/**
 * Grow-Link Pay — escrow account setup, agent assignment and approval workflow.
 *
 * Lifecycle: draft → pending_approval → approved | rejected, plus suspend /
 * reinstate for live accounts. Every transition is written to
 * pay_escrow_account_events with the acting user.
 */
import { assertAnyRole } from "@/lib/authz";
import type { AppRole } from "@/lib/rbac";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

/** Roles allowed to set up escrow accounts and assign agents. */
export const ESCROW_OPERATOR_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];
/** Roles allowed to approve, reject or suspend an escrow account. */
export const ESCROW_APPROVER_ROLES: AppRole[] = ["finance_officer"];

export type EscrowStatus = "draft" | "pending_approval" | "approved" | "rejected" | "suspended";

/** Funding categories an escrow account can be dedicated to. */
export const ESCROW_CATEGORIES = [
  "general",
  "accommodation",
  "living_allowance",
  "tuition",
  "books",
  "transport",
  "other",
] as const;
export type EscrowCategory = (typeof ESCROW_CATEGORIES)[number];

export type EscrowAccount = {
  id: string;
  name: string;
  purpose: string | null;
  category: EscrowCategory;
  academicYear: string | null;
  funderId: string | null;
  funderName: string | null;
  universityId: string | null;
  universityName: string | null;
  accommodationId: string | null;
  accommodationName: string | null;
  bankName: string | null;
  accountHolder: string | null;
  accountNumberLast4: string | null;
  branchCode: string | null;
  currency: string;
  openingBalance: number;
  status: EscrowStatus;
  agentUserId: string | null;
  agentName: string | null;
  agentEmail: string | null;
  agentAssignedAt: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  decisionNotes: string | null;
  createdAt: string;
};

export type EscrowEvent = {
  id: string;
  accountId: string;
  action: string;
  actorName: string | null;
  detail: Json;
  createdAt: string;
};

export type EscrowAgentOption = {
  userId: string;
  name: string;
  email: string | null;
  roles: string[];
};

export type EscrowOverview = {
  accounts: EscrowAccount[];
  events: EscrowEvent[];
  agents: EscrowAgentOption[];
  funders: { id: string; name: string }[];
  universities: { id: string; name: string }[];
  accommodations: { id: string; name: string }[];
  canApprove: boolean;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function assertOperator(ctx: Ctx) {
  await assertAnyRole(
    ctx.supabase,
    ctx.userId,
    ESCROW_OPERATOR_ROLES,
    "Only the bursary finance office can manage escrow accounts.",
    "escrow account setup",
  );
}

async function assertApprover(ctx: Ctx) {
  await assertAnyRole(
    ctx.supabase,
    ctx.userId,
    ESCROW_APPROVER_ROLES,
    "Only a finance officer or super admin can approve escrow accounts.",
    "escrow account approval",
  );
}

async function isApprover(ctx: Ctx) {
  try {
    await assertApprover(ctx);
    return true;
  } catch {
    return false;
  }
}

async function log(
  db: SupabaseClient<Database>,
  accountId: string,
  actorId: string,
  action: string,
  detail: Json = {},
) {
  await db
    .from("pay_escrow_account_events")
    .insert({ account_id: accountId, actor_id: actorId, action, detail });
}

/**
 * Notify escrow stakeholders on the channels each of them chose (in-portal,
 * email, SMS) using the shared Grow-Link Pay notification settings/templates.
 */
async function notifyEscrow(
  db: SupabaseClient<Database>,
  event: "pay_escrow_submitted" | "pay_escrow_decision",
  input: {
    userIds: string[];
    accountName: string;
    status: string;
    decision?: string;
    notes?: string;
    portalTitle: string;
    portalBody: string;
  },
) {
  const ids = Array.from(new Set(input.userIds.filter(Boolean)));
  if (!ids.length) return 0;
  const { notifyPayEvent } = await import("@/lib/pay-notify.server");
  const { data: profiles } = await db
    .from("profiles")
    .select("id, full_name, email, phone")
    .in("id", ids);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  let sent = 0;
  for (const uid of ids) {
    const p = byId.get(uid);
    sent += await notifyPayEvent(
      db,
      event,
      {
        userId: uid,
        name: p?.full_name ?? "there",
        email: p?.email ?? null,
        phone: p?.phone ?? null,
        link: "/admin/escrow-accounts",
      },
      {
        student_name: "",
        merchant_name: input.accountName,
        amount: "",
        period: "",
        reference: "",
        category: "escrow",
        status: input.status,
        escrow_account: input.accountName,
        decision: input.decision ?? "",
        notes: input.notes ?? "",
      },
      input.portalBody,
    );
  }
  return sent;
}

async function people(db: SupabaseClient<Database>, ids: (string | null)[]) {
  const unique = Array.from(new Set(ids.filter((id): id is string => id !== null)));
  if (!unique.length) return new Map<string, { name: string | null; email: string | null }>();
  const { data } = await db.from("profiles").select("id, full_name, email").in("id", unique);
  return new Map(
    (data ?? []).map((r) => [r.id, { name: r.full_name ?? null, email: r.email ?? null }]),
  );
}

export async function loadEscrowOverview(ctx: Ctx): Promise<EscrowOverview> {
  await assertOperator(ctx);
  const db = await admin();

  const [accountsRes, eventsRes, agentRolesRes, fundersRes, accosRes, unisRes] = await Promise.all([
    db
      .from("pay_escrow_accounts")
      .select("*, funders(name), accommodations(name), universities(name)")
      .order("created_at", { ascending: false })
      .limit(300),
    db
      .from("pay_escrow_account_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
    db
      .from("user_roles")
      .select("user_id, role")
      .in("role", ["finance_officer", "manager", "campus_admin", "super_admin"]),
    db.from("funders").select("id, name").order("name").limit(300),
    db.from("accommodations").select("id, name").order("name").limit(500),
    db.from("universities").select("id, name").order("name").limit(500),
  ]);

  const accountRows = accountsRes.data ?? [];
  const eventRows = eventsRes.data ?? [];
  const roleRows = agentRolesRes.data ?? [];

  const directory = await people(db, [
    ...accountRows.flatMap((r) => [r.agent_user_id, r.approved_by]),
    ...eventRows.map((r) => r.actor_id),
    ...roleRows.map((r) => r.user_id),
  ]);

  const byUser = new Map<string, string[]>();
  for (const row of roleRows) {
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row.role]);
  }

  const agents: EscrowAgentOption[] = Array.from(byUser.entries())
    .map(([userId, roles]) => ({
      userId,
      name: directory.get(userId)?.name ?? directory.get(userId)?.email ?? "Unnamed user",
      email: directory.get(userId)?.email ?? null,
      roles,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    canApprove: await isApprover(ctx),
    agents,
    funders: (fundersRes.data ?? []).map((f) => ({ id: f.id, name: f.name })),
    universities: (unisRes.data ?? []).map((u) => ({ id: u.id, name: u.name })),
    accommodations: (accosRes.data ?? []).map((a) => ({ id: a.id, name: a.name })),
    accounts: accountRows.map((r) => ({
      id: r.id,
      name: r.name,
      purpose: r.purpose,
      category: (r.category ?? "general") as EscrowCategory,
      academicYear: r.academic_year ?? null,
      funderId: r.funder_id,
      funderName: r.funders?.name ?? null,
      universityId: r.university_id ?? null,
      universityName: r.universities?.name ?? null,
      accommodationId: r.accommodation_id,
      accommodationName: r.accommodations?.name ?? null,

      bankName: r.bank_name,
      accountHolder: r.account_holder,
      accountNumberLast4: r.account_number_last4,
      branchCode: r.branch_code,
      currency: r.currency ?? "ZAR",
      openingBalance: Number(r.opening_balance ?? 0),
      status: r.status as EscrowStatus,
      agentUserId: r.agent_user_id,
      agentName: r.agent_user_id ? (directory.get(r.agent_user_id)?.name ?? null) : null,
      agentEmail: r.agent_user_id ? (directory.get(r.agent_user_id)?.email ?? null) : null,
      agentAssignedAt: r.agent_assigned_at,
      submittedAt: r.submitted_at,
      approvedAt: r.approved_at,
      approvedByName: r.approved_by ? (directory.get(r.approved_by)?.name ?? null) : null,
      decisionNotes: r.decision_notes,
      createdAt: r.created_at,
    })),
    events: eventRows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      action: r.action,
      actorName: r.actor_id ? (directory.get(r.actor_id)?.name ?? null) : null,
      detail: r.detail ?? {},
      createdAt: r.created_at,
    })),
  };
}

export type EscrowAccountInput = {
  id?: string | null;
  name: string;
  purpose: string | null;
  category?: EscrowCategory | null;
  academicYear?: string | null;
  funderId: string | null;
  universityId?: string | null;
  accommodationId: string | null;
  bankName: string | null;
  accountHolder: string | null;
  accountNumberLast4: string | null;
  branchCode: string | null;
  currency: string;
  openingBalance: number;
};

export async function saveEscrowAccount(ctx: Ctx, input: EscrowAccountInput) {
  await assertOperator(ctx);
  const name = input.name.trim();
  if (name.length < 3) throw new Error("Give the escrow account a name of at least 3 characters.");
  const last4 = (input.accountNumberLast4 ?? "").trim();
  if (last4 && !/^\d{4}$/.test(last4))
    throw new Error("Enter only the last 4 digits of the account number.");
  const category = (input.category ?? "general") as EscrowCategory;
  if (!ESCROW_CATEGORIES.includes(category)) throw new Error("Choose a valid funding category.");
  const academicYear = (input.academicYear ?? "").trim();
  if (academicYear && !/^\d{4}$/.test(academicYear))
    throw new Error("Enter the academic year as four digits, for example 2026.");

  const db = await admin();

  // One live account per funder + institution + category + year keeps releases unambiguous.
  if (category !== "general") {
    const { data: sameScope } = await db
      .from("pay_escrow_accounts")
      .select("id, name, funder_id, university_id, academic_year")
      .eq("category", category)
      .neq("status", "closed");
    const clash = (sameScope ?? []).find(
      (r) =>
        r.id !== input.id &&
        (r.funder_id ?? null) === (input.funderId || null) &&
        (r.university_id ?? null) === (input.universityId || null) &&
        (r.academic_year ?? null) === (academicYear || null),
    );
    if (clash) {
      throw new Error(
        `"${clash.name}" already covers this funder, institution and category for that year.`,
      );
    }
  }

  const payload = {
    name,
    purpose: input.purpose?.trim() || null,
    category,
    academic_year: academicYear || null,
    funder_id: input.funderId || null,
    university_id: input.universityId || null,
    accommodation_id: input.accommodationId || null,
    bank_name: input.bankName?.trim() || null,
    account_holder: input.accountHolder?.trim() || null,
    account_number_last4: last4 || null,
    branch_code: input.branchCode?.trim() || null,
    currency: input.currency || "ZAR",
    opening_balance: Number.isFinite(input.openingBalance) ? input.openingBalance : 0,
  };

  if (input.id) {
    const current = await db
      .from("pay_escrow_accounts")
      .select("status")
      .eq("id", input.id)
      .maybeSingle();
    if (!current.data) throw new Error("That escrow account could not be found.");
    if (current.data.status === "approved") {
      throw new Error(
        "Approved accounts are locked. Suspend the account before editing its banking details.",
      );
    }
    const { error } = await db.from("pay_escrow_accounts").update(payload).eq("id", input.id);
    if (error) throw new Error(error.message);
    await log(db, input.id, ctx.userId, "updated", { name });
    return { id: input.id };
  }

  const { data, error } = await db
    .from("pay_escrow_accounts")
    .insert({ ...payload, created_by: ctx.userId, status: "draft" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await log(db, data.id, ctx.userId, "created", { name });
  return { id: data.id as string };
}

export async function assignEscrowAgent(
  ctx: Ctx,
  input: { accountId: string; agentUserId: string | null },
) {
  await assertOperator(ctx);
  const db = await admin();
  const now = new Date().toISOString();

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      agent_user_id: input.agentUserId,
      agent_assigned_at: input.agentUserId ? now : null,
      agent_assigned_by: input.agentUserId ? ctx.userId : null,
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);

  await log(
    db,
    input.accountId,
    ctx.userId,
    input.agentUserId ? "agent_assigned" : "agent_cleared",
    {
      agent_user_id: input.agentUserId,
    },
  );

  if (input.agentUserId) {
    const { data: account } = await db
      .from("pay_escrow_accounts")
      .select("name")
      .eq("id", input.accountId)
      .maybeSingle();
    await db.from("notifications").insert({
      user_id: input.agentUserId,
      title: "You are the escrow agent for an account",
      body: `You have been assigned as the responsible agent for the escrow account "${account?.name ?? "Escrow account"}".`,
      category: "payment",
      event_type: "escrow_agent_assigned",
      link: "/admin/escrow-accounts",
    });
  }
  return { ok: true as const };
}

export async function submitEscrowAccount(ctx: Ctx, accountId: string) {
  await assertOperator(ctx);
  const db = await admin();

  const { data: account } = await db
    .from("pay_escrow_accounts")
    .select("*")
    .eq("id", accountId)
    .maybeSingle();
  if (!account) throw new Error("That escrow account could not be found.");
  if (!account.agent_user_id)
    throw new Error("Assign a responsible agent before submitting for approval.");
  if (!account.bank_name || !account.account_holder || !account.account_number_last4) {
    throw new Error(
      "Capture the bank, account holder and last 4 digits before submitting for approval.",
    );
  }
  if (!["draft", "rejected"].includes(account.status)) {
    throw new Error("Only draft or rejected accounts can be submitted for approval.");
  }

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: "pending_approval",
      submitted_at: new Date().toISOString(),
      submitted_by: ctx.userId,
      decision_notes: null,
    })
    .eq("id", accountId);
  if (error) throw new Error(error.message);
  await log(db, accountId, ctx.userId, "submitted", {});

  const approvers = await db
    .from("user_roles")
    .select("user_id")
    .in("role", ["finance_officer", "super_admin"]);
  await notifyEscrow(db, "pay_escrow_submitted", {
    userIds: (approvers.data ?? []).map((r) => r.user_id),
    accountName: account.name,
    status: "Awaiting escrow-agent approval",
    portalTitle: "Escrow account awaiting approval",
    portalBody: `"${account.name}" has been submitted for escrow approval.`,
  });

  return { ok: true as const };
}

export async function decideEscrowAccount(
  ctx: Ctx,
  input: { accountId: string; decision: "approved" | "rejected"; notes: string },
) {
  await assertApprover(ctx);
  const notes = input.notes.trim();
  if (input.decision === "rejected" && notes.length < 10) {
    throw new Error("Give a written reason of at least 10 characters when rejecting.");
  }

  const db = await admin();
  const { data: account } = await db
    .from("pay_escrow_accounts")
    .select("*")
    .eq("id", input.accountId)
    .maybeSingle();
  if (!account) throw new Error("That escrow account could not be found.");
  if (account.status !== "pending_approval")
    throw new Error("Only accounts awaiting approval can be decided.");

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: input.decision,
      approved_at: new Date().toISOString(),
      approved_by: ctx.userId,
      decision_notes: notes || null,
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);
  await log(
    db,
    input.accountId,
    ctx.userId,
    input.decision === "approved" ? "approved" : "rejected",
    { notes },
  );

  const recipients = Array.from(
    new Set([account.agent_user_id, account.created_by, account.submitted_by].filter(Boolean)),
  );
  await notifyEscrow(db, "pay_escrow_decision", {
    userIds: recipients as string[],
    accountName: account.name,
    status: input.decision === "approved" ? "Approved" : "Rejected",
    decision: input.decision === "approved" ? "approved" : "rejected",
    notes,
    portalTitle:
      input.decision === "approved" ? "Escrow account approved" : "Escrow account rejected",
    portalBody:
      input.decision === "approved"
        ? `"${account.name}" is approved and may now receive escrow funds.`
        : `"${account.name}" was rejected. ${notes}`,
  });
  return { ok: true as const };
}

export async function setEscrowSuspension(
  ctx: Ctx,
  input: { accountId: string; suspend: boolean; reason: string },
) {
  await assertApprover(ctx);
  const db = await admin();
  const { data: account } = await db
    .from("pay_escrow_accounts")
    .select("status, name")
    .eq("id", input.accountId)
    .maybeSingle();
  if (!account) throw new Error("That escrow account could not be found.");

  if (input.suspend && account.status !== "approved")
    throw new Error("Only approved accounts can be suspended.");
  if (!input.suspend && account.status !== "suspended")
    throw new Error("Only suspended accounts can be reinstated.");
  if (input.suspend && input.reason.trim().length < 10) {
    throw new Error("Give a written reason of at least 10 characters when suspending.");
  }

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: input.suspend ? "suspended" : "approved",
      decision_notes: input.reason.trim() || null,
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);
  await log(db, input.accountId, ctx.userId, input.suspend ? "suspended" : "reinstated", {
    reason: input.reason.trim(),
  });
  return { ok: true as const };
}
