/**
 * Grow-Link Pay — per-escrow disbursement approval rules.
 *
 * Each escrow account carries its own payout rules:
 *   • require_agent_approval   — the assigned escrow agent must sign off each payout
 *   • require_finance_approval — the bursary finance office must also sign off
 *   • auto_approve_below       — payouts under this rand value skip sign-off
 *
 * Before money moves, `assertPayoutCleared` resolves the covering escrow
 * account, opens a payout approval request if one is required, and blocks the
 * release until every required signatory has approved.
 */
import { assertAnyRole } from "@/lib/authz";
import type { AppRole } from "@/lib/rbac";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Database, Tables, TablesUpdate } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

/** Roles that may edit payout rules and sign off as the finance office. */
export const PAYOUT_FINANCE_ROLES: AppRole[] = ["finance_officer"];
/** Roles that may view the payout approval queue. */
export const PAYOUT_VIEW_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];

export type PayoutApproval = {
  id: string;
  escrowAccountId: string;
  escrowAccountName: string | null;
  authorizationId: string | null;
  reference: string | null;
  studentId: string | null;
  studentName: string | null;
  amount: number;
  purpose: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  requireAgent: boolean;
  requireFinance: boolean;
  agentUserId: string | null;
  agentName: string | null;
  agentDecision: "approved" | "rejected" | null;
  agentDecidedAt: string | null;
  agentNotes: string | null;
  financeDecision: "approved" | "rejected" | null;
  financeDecidedByName: string | null;
  financeDecidedAt: string | null;
  financeNotes: string | null;
  createdAt: string;
};

function parsePayoutApprovalStatus(status: string): PayoutApproval["status"] {
  switch (status) {
    case "pending":
    case "approved":
    case "rejected":
    case "cancelled":
      return status;
    default:
      throw new Error(`Unexpected payout approval status: ${status}`);
  }
}

function parseApprovalDecision(decision: string | null): "approved" | "rejected" | null {
  switch (decision) {
    case null:
      return null;
    case "approved":
    case "rejected":
      return decision;
    default:
      throw new Error(`Unexpected payout approval decision: ${decision}`);
  }
}

export type PayoutRule = {
  accountId: string;
  accountName: string;
  status: string;
  agentUserId: string | null;
  agentName: string | null;
  requireAgentApproval: boolean;
  requireFinanceApproval: boolean;
  autoApproveBelow: number;
};

export type PayoutApprovalOverview = {
  rules: PayoutRule[];
  approvals: PayoutApproval[];
  isFinance: boolean;
  userId: string;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function assertViewer(ctx: Ctx) {
  await assertAnyRole(
    ctx.supabase,
    ctx.userId,
    PAYOUT_VIEW_ROLES,
    "Only the bursary finance office can review payout approvals.",
    "payout approvals",
  );
}

async function assertFinance(ctx: Ctx) {
  await assertAnyRole(
    ctx.supabase,
    ctx.userId,
    PAYOUT_FINANCE_ROLES,
    "Only a finance officer or super admin can do this.",
    "payout approval rules",
  );
}

async function isFinance(ctx: Ctx) {
  try {
    await assertFinance(ctx);
    return true;
  } catch {
    return false;
  }
}

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function notify(
  db: SupabaseClient<Database>,
  rows: { user_id: string; title: string; body: string }[],
) {
  const unique = rows.filter((r) => r.user_id);
  if (!unique.length) return;
  await db.from("notifications").insert(
    unique.map((r) => ({
      ...r,
      category: "payment",
      event_type: "pay_payout_approval",
      link: "/admin/payout-approvals",
    })),
  );
}

async function financeUserIds(db: SupabaseClient<Database>): Promise<string[]> {
  const { data } = await db
    .from("user_roles")
    .select("user_id")
    .in("role", ["finance_officer", "super_admin"]);
  return Array.from(new Set((data ?? []).map((r) => r.user_id)));
}

/* --------------------------- rules and the queue -------------------------- */

export async function loadPayoutApprovalOverview(ctx: Ctx): Promise<PayoutApprovalOverview> {
  await assertViewer(ctx);
  const db = await admin();

  const [accountsRes, approvalsRes] = await Promise.all([
    db
      .from("pay_escrow_accounts")
      .select(
        "id, name, status, agent_user_id, require_agent_approval, require_finance_approval, auto_approve_below",
      )
      .order("name")
      .limit(300),
    db
      .from("pay_payout_approvals")
      .select(
        "*, pay_escrow_accounts(name), pay_authorizations(reference), students(first_name, last_name)",
      )
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  const accounts = accountsRes.data ?? [];
  const approvals = approvalsRes.data ?? [];

  const ids = Array.from(
    new Set(
      [
        ...accounts.map((a) => a.agent_user_id),
        ...approvals.flatMap((a) => [a.agent_user_id, a.finance_decided_by]),
      ].filter((id): id is string => id !== null),
    ),
  );
  const { data: profiles } = ids.length
    ? await db.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] };
  const nameOf = (id: string | null) => {
    if (!id) return null;
    const p = (profiles ?? []).find((x) => x.id === id);
    return p?.full_name ?? p?.email ?? null;
  };

  return {
    isFinance: await isFinance(ctx),
    userId: ctx.userId,
    rules: accounts.map((a) => ({
      accountId: a.id,
      accountName: a.name,
      status: a.status,
      agentUserId: a.agent_user_id ?? null,
      agentName: nameOf(a.agent_user_id ?? null),
      requireAgentApproval: !!a.require_agent_approval,
      requireFinanceApproval: !!a.require_finance_approval,
      autoApproveBelow: Number(a.auto_approve_below ?? 0),
    })),
    approvals: approvals.map((r) => ({
      id: r.id,
      escrowAccountId: r.escrow_account_id,
      escrowAccountName: r.pay_escrow_accounts?.name ?? null,
      authorizationId: r.authorization_id,
      reference: r.pay_authorizations?.reference ?? null,
      studentId: r.student_id,
      studentName: r.students
        ? `${r.students.first_name ?? ""} ${r.students.last_name ?? ""}`.trim() || null
        : null,
      amount: Number(r.amount ?? 0),
      purpose: r.purpose,
      status: parsePayoutApprovalStatus(r.status),
      requireAgent: !!r.require_agent,
      requireFinance: !!r.require_finance,
      agentUserId: r.agent_user_id,
      agentName: nameOf(r.agent_user_id),
      agentDecision: parseApprovalDecision(r.agent_decision),
      agentDecidedAt: r.agent_decided_at,
      agentNotes: r.agent_notes,
      financeDecision: parseApprovalDecision(r.finance_decision),
      financeDecidedByName: nameOf(r.finance_decided_by),
      financeDecidedAt: r.finance_decided_at,
      financeNotes: r.finance_notes,
      createdAt: r.created_at,
    })),
  };
}

export type PayoutRuleInput = {
  accountId: string;
  requireAgentApproval: boolean;
  requireFinanceApproval: boolean;
  autoApproveBelow: number;
};

export async function savePayoutRules(ctx: Ctx, input: PayoutRuleInput) {
  await assertFinance(ctx);
  const threshold = Number.isFinite(input.autoApproveBelow)
    ? Math.max(0, input.autoApproveBelow)
    : 0;
  const db = await admin();
  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      require_agent_approval: input.requireAgentApproval,
      require_finance_approval: input.requireFinanceApproval,
      auto_approve_below: threshold,
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);

  await db.from("pay_escrow_account_events").insert({
    account_id: input.accountId,
    actor_id: ctx.userId,
    action: "payout_rules_updated",
    detail: {
      requireAgentApproval: input.requireAgentApproval,
      requireFinanceApproval: input.requireFinanceApproval,
      autoApproveBelow: threshold,
    },
  });
  return { ok: true };
}

/* ------------------------------- decisions -------------------------------- */

function settle(
  row: Pick<
    Tables<"pay_payout_approvals">,
    "require_agent" | "require_finance" | "agent_decision" | "finance_decision"
  >,
) {
  const agentOk = !row.require_agent || row.agent_decision === "approved";
  const financeOk = !row.require_finance || row.finance_decision === "approved";
  if (row.agent_decision === "rejected" || row.finance_decision === "rejected") return "rejected";
  return agentOk && financeOk ? "approved" : "pending";
}

export async function decidePayoutApproval(
  ctx: Ctx,
  input: {
    approvalId: string;
    as: "agent" | "finance";
    decision: "approved" | "rejected";
    notes: string;
  },
) {
  const notes = (input.notes ?? "").trim();
  if (input.decision === "rejected" && notes.length < 10) {
    throw new Error("Give a written reason of at least 10 characters when rejecting a payout.");
  }

  const db = await admin();
  const { data: row, error } = await db
    .from("pay_payout_approvals")
    .select("*, pay_escrow_accounts(name)")
    .eq("id", input.approvalId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) throw new Error("That payout approval could not be found.");
  if (row.status !== "pending") throw new Error("This payout has already been settled.");

  if (input.as === "agent") {
    if (row.agent_user_id !== ctx.userId) {
      throw new Error("Only the escrow agent assigned to this account can sign off as the agent.");
    }
    if (row.require_finance && row.finance_decided_by === ctx.userId) {
      throw new Error(
        "You already signed this payout for the finance office — the escrow agent sign-off must come from someone else.",
      );
    }
  } else {
    await assertFinance(ctx);
    if (row.require_agent && row.agent_decided_by === ctx.userId) {
      throw new Error(
        "You already signed this payout as the escrow agent — the finance office sign-off must come from someone else.",
      );
    }
  }

  const now = new Date().toISOString();
  const patch: TablesUpdate<"pay_payout_approvals"> =
    input.as === "agent"
      ? {
          agent_decision: input.decision,
          agent_decided_by: ctx.userId,
          agent_decided_at: now,
          agent_notes: notes || null,
        }
      : {
          finance_decision: input.decision,
          finance_decided_by: ctx.userId,
          finance_decided_at: now,
          finance_notes: notes || null,
        };

  const next = settle({ ...row, ...patch });
  patch["status"] = next;

  const upd = await db
    .from("pay_payout_approvals")
    .update(patch)
    .eq("id", row.id)
    .select("*")
    .single();
  if (upd.error) throw new Error(upd.error.message);

  const label = `${zar(Number(row.amount))} on ${row.pay_escrow_accounts?.name ?? "escrow account"}`;
  const recipients = new Set<string>();
  if (row.requested_by) recipients.add(row.requested_by);
  if (next === "approved" || next === "rejected") {
    for (const uid of await financeUserIds(db)) recipients.add(uid);
  } else if (input.as === "agent" && row.require_finance) {
    for (const uid of await financeUserIds(db)) recipients.add(uid);
  } else if (
    input.as === "finance" &&
    row.require_agent &&
    !row.agent_decision &&
    row.agent_user_id
  ) {
    recipients.add(row.agent_user_id);
  }
  recipients.delete(ctx.userId);

  await notify(
    db,
    Array.from(recipients).map((uid) => ({
      user_id: uid,
      title:
        next === "approved"
          ? "Payout approved — ready to release"
          : next === "rejected"
            ? "Payout rejected"
            : "Payout awaiting the next sign-off",
      body:
        next === "pending"
          ? `${label} has one sign-off and still needs the other before funds can move.`
          : `${label} was ${next}${notes ? `: ${notes}` : "."}`,
    })),
  );

  return { status: next as "pending" | "approved" | "rejected" };
}

export async function cancelPayoutApproval(ctx: Ctx, approvalId: string) {
  await assertFinance(ctx);
  const db = await admin();
  const { error } = await db
    .from("pay_payout_approvals")
    .update({ status: "cancelled" })
    .eq("id", approvalId)
    .eq("status", "pending");
  if (error) throw new Error(error.message);
  return { ok: true };
}

/* ------------------------------- the gate --------------------------------- */

export type PayoutCover = { id: string; name: string; status: string; agentUserId: string | null };

/**
 * Block a release until this escrow account's own approval rules are satisfied.
 * Opens a pending approval request (and notifies the signatories) the first
 * time a payout is attempted.
 */
export async function assertPayoutCleared(
  db: SupabaseClient<Database>,
  cover: PayoutCover,
  input: {
    authorizationId?: string | null;
    studentId?: string | null;
    amount: number;
    purpose?: string | null;
    actorId?: string | null;
    what?: string;
  },
) {
  const { data: account, error } = await db
    .from("pay_escrow_accounts")
    .select("require_agent_approval, require_finance_approval, auto_approve_below")
    .eq("id", cover.id)
    .maybeSingle();
  if (error) throw new Error(error.message);

  const amount = Number(input.amount ?? 0);
  const threshold = Number(account?.auto_approve_below ?? 0);
  let requireAgent = !!account?.require_agent_approval;
  let requireFinance = !!account?.require_finance_approval;
  if (threshold > 0 && amount > 0 && amount < threshold) {
    requireAgent = false;
    requireFinance = false;
  }
  if (!requireAgent && !requireFinance) return { cleared: true as const, approvalId: null };

  if (requireAgent && !cover.agentUserId) {
    throw new Error(
      `${input.what ?? "This payment"} cannot be released: the escrow account “${cover.name}” requires agent sign-off but has no assigned escrow agent.`,
    );
  }

  // Re-use an existing request for the same authorization, otherwise open one.
  let existing: Tables<"pay_payout_approvals"> | null = null;
  if (input.authorizationId) {
    const { data } = await db
      .from("pay_payout_approvals")
      .select("*")
      .eq("authorization_id", input.authorizationId)
      .in("status", ["pending", "approved", "rejected"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    existing = data ?? null;
  }

  if (existing?.status === "approved")
    return { cleared: true as const, approvalId: existing.id as string };

  if (!existing) {
    const { data: created, error: insErr } = await db
      .from("pay_payout_approvals")
      .insert({
        escrow_account_id: cover.id,
        authorization_id: input.authorizationId ?? null,
        student_id: input.studentId ?? null,
        amount,
        purpose: input.purpose ?? null,
        require_agent: requireAgent,
        require_finance: requireFinance,
        agent_user_id: cover.agentUserId,
        requested_by: input.actorId ?? null,
      })
      .select("id")
      .single();
    if (insErr) throw new Error(insErr.message);

    const recipients = new Set<string>();
    if (requireAgent && cover.agentUserId) recipients.add(cover.agentUserId);
    if (requireFinance) for (const uid of await financeUserIds(db)) recipients.add(uid);
    if (input.actorId) recipients.delete(input.actorId);
    await notify(
      db,
      Array.from(recipients).map((uid) => ({
        user_id: uid,
        title: "Payout needs your approval",
        body: `${zar(amount)} on “${cover.name}” is waiting for sign-off before the funds can be released.`,
      })),
    );

    throw new Error(
      `${input.what ?? "This payment"} needs approval first. A payout approval request for ${zar(amount)} has been sent to ${[
        requireAgent ? "the assigned escrow agent" : null,
        requireFinance ? "the finance office" : null,
      ]
        .filter(Boolean)
        .join(" and ")}. Release it again once the sign-off is in.`,
    );
  }

  if (existing.status === "rejected") {
    throw new Error(
      `${input.what ?? "This payment"} was rejected at payout approval${
        existing.agent_notes || existing.finance_notes
          ? `: ${existing.finance_notes ?? existing.agent_notes}`
          : "."
      }`,
    );
  }

  const outstanding = [
    existing.require_agent && existing.agent_decision !== "approved"
      ? "the assigned escrow agent"
      : null,
    existing.require_finance && existing.finance_decision !== "approved"
      ? "the finance office"
      : null,
  ].filter(Boolean);
  throw new Error(
    `${input.what ?? "This payment"} is still awaiting payout approval from ${outstanding.join(" and ")}.`,
  );
}
