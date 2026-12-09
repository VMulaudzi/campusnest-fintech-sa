/**
 * Grow-Link Pay — funder escrow accounts per programme / university.
 *
 * Onboarding: draft → pending_approval → approved (active) → suspended /
 * closed. Money movement is recorded in pay_escrow_ledger and the balance
 * controls (opening, deposits, reserved, settled, fees, available) are
 * calculated in the database so every surface agrees.
 *
 * Visibility is scoped: administrators and the bursary finance office see
 * every account; a funder only ever sees its own; a university team only its
 * own institution.
 */
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Database, Json, Tables } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type EscrowScope = {
  isAdmin: boolean;
  funderIds: string[];
  universityIds: string[];
};

export type EscrowBalances = {
  opening: number;
  deposits: number;
  reserved: number;
  settled: number;
  fees: number;
  available: number;
};

export type ProgrammeAccount = {
  id: string;
  name: string;
  purpose: string | null;
  funderId: string | null;
  funderName: string | null;
  universityId: string | null;
  universityName: string | null;
  programmeCode: string | null;
  academicYear: string | null;
  currency: string;
  status: string;
  bankName: string | null;
  accountHolder: string | null;
  accountNumberLast4: string | null;
  decisionNotes: string | null;
  closeReason: string | null;
  createdAt: string;
  balances: EscrowBalances;
  openPayouts: number;
};

export type EscrowMovement = {
  id: string;
  accountId: string;
  accountName: string;
  entryType: string;
  amount: number;
  reference: string | null;
  description: string | null;
  createdAt: string;
};

export type EscrowWorkspace = {
  scope: EscrowScope;
  accounts: ProgrammeAccount[];
  movements: EscrowMovement[];
  funders: { id: string; name: string }[];
  universities: { id: string; name: string }[];
  canManage: boolean;
  canApprove: boolean;
};

const num = (v: unknown) => Number(v ?? 0) || 0;

async function role(ctx: Ctx, name: Database["public"]["Enums"]["app_role"]) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: name });
  return data === true;
}

export async function resolveScope(ctx: Ctx): Promise<EscrowScope> {
  const db = await admin();
  const [isSuper, isFinance, isManager, isCampus, isGl] = await Promise.all([
    role(ctx, "super_admin"),
    role(ctx, "finance_officer"),
    role(ctx, "manager"),
    role(ctx, "campus_admin"),
    role(ctx, "grow_link_admin"),
  ]);
  const isAdmin = isSuper || isFinance || isManager || isCampus || isGl;

  const [funders, unis] = await Promise.all([
    db.from("funders").select("id").eq("owner_user_id", ctx.userId),
    db.from("staff_university_assignments").select("university_id").eq("user_id", ctx.userId),
  ]);

  return {
    isAdmin,
    funderIds: (funders.data ?? []).map((r) => r.id),
    universityIds: (unis.data ?? []).map((r) => r.university_id),
  };
}

function assertVisible(
  scope: EscrowScope,
  row: Pick<Tables<"pay_escrow_accounts">, "funder_id" | "university_id">,
) {
  if (scope.isAdmin) return;
  const mine =
    (row.funder_id && scope.funderIds.includes(row.funder_id)) ||
    (row.university_id && scope.universityIds.includes(row.university_id));
  if (!mine) throw new Error("That escrow account is not available to you.");
}

async function balances(db: SupabaseClient<Database>, accountId: string): Promise<EscrowBalances> {
  const { data } = await db.rpc("pay_escrow_balances", { _account_id: accountId });
  const r = data?.[0];
  if (!r) throw new Error("Could not load the escrow account balance.");
  return {
    opening: num(r.opening),
    deposits: num(r.deposits),
    reserved: num(r.reserved),
    settled: num(r.settled),
    fees: num(r.fees),
    available: num(r.available),
  };
}

async function logEvent(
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

/* --------------------------------- Read ---------------------------------- */

export async function loadEscrowWorkspace(ctx: Ctx): Promise<EscrowWorkspace> {
  const scope = await resolveScope(ctx);
  const db = await admin();

  let q = db
    .from("pay_escrow_accounts")
    .select("*, funders(name), universities(name)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (!scope.isAdmin) {
    const filters = [
      ...scope.funderIds.map((id) => `funder_id.eq.${id}`),
      ...scope.universityIds.map((id) => `university_id.eq.${id}`),
    ];
    if (!filters.length) {
      return {
        scope,
        accounts: [],
        movements: [],
        funders: [],
        universities: [],
        canManage: false,
        canApprove: false,
      };
    }
    q = q.or(filters.join(","));
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const ids = rows.map((r) => r.id);

  const [payoutsRes, movementsRes, fundersRes, unisRes] = await Promise.all([
    ids.length
      ? db
          .from("pay_student_payouts")
          .select("escrow_account_id, status")
          .in("escrow_account_id", ids)
          .in("status", ["awaiting_verification", "ready", "reserved", "processing", "on_hold"])
      : Promise.resolve({ data: [] }),
    ids.length
      ? db
          .from("pay_escrow_ledger")
          .select("*")
          .in("account_id", ids)
          .order("created_at", { ascending: false })
          .limit(400)
      : Promise.resolve({ data: [] }),
    scope.isAdmin
      ? db.from("funders").select("id, name").order("name").limit(300)
      : db
          .from("funders")
          .select("id, name")
          .in(
            "id",
            scope.funderIds.length ? scope.funderIds : ["00000000-0000-0000-0000-000000000000"],
          ),
    scope.isAdmin
      ? db.from("universities").select("id, name").order("name").limit(300)
      : db
          .from("universities")
          .select("id, name")
          .in(
            "id",
            scope.universityIds.length
              ? scope.universityIds
              : ["00000000-0000-0000-0000-000000000000"],
          ),
  ]);

  const openByAccount = new Map<string, number>();
  for (const p of payoutsRes.data ?? []) {
    if (!p.escrow_account_id) continue;
    openByAccount.set(p.escrow_account_id, (openByAccount.get(p.escrow_account_id) ?? 0) + 1);
  }
  const nameById = new Map(rows.map((r) => [r.id, r.name]));

  const accounts: ProgrammeAccount[] = [];
  for (const r of rows) {
    accounts.push({
      id: r.id,
      name: r.name,
      purpose: r.purpose,
      funderId: r.funder_id,
      funderName: r.funders?.name ?? null,
      universityId: r.university_id,
      universityName: r.universities?.name ?? null,
      programmeCode: r.programme_code,
      academicYear: r.academic_year,
      currency: r.currency ?? "ZAR",
      status: r.status,
      bankName: r.bank_name,
      accountHolder: r.account_holder,
      accountNumberLast4: r.account_number_last4,
      decisionNotes: r.decision_notes,
      closeReason: r.close_reason,
      createdAt: r.created_at,
      balances: await balances(db, r.id),
      openPayouts: openByAccount.get(r.id) ?? 0,
    });
  }

  return {
    scope,
    accounts,
    movements: (movementsRes.data ?? []).map((m) => ({
      id: m.id,
      accountId: m.account_id,
      accountName: nameById.get(m.account_id) ?? "—",
      entryType: m.entry_type,
      amount: num(m.amount),
      reference: m.reference,
      description: m.description,
      createdAt: m.created_at,
    })),
    funders: fundersRes.data ?? [],
    universities: unisRes.data ?? [],
    canManage: scope.isAdmin,
    canApprove: (await role(ctx, "super_admin")) || (await role(ctx, "finance_officer")),
  };
}

/* -------------------------------- Write ---------------------------------- */

export type ProgrammeAccountInput = {
  id?: string | null;
  name: string;
  purpose?: string | null;
  funderId: string;
  universityId?: string | null;
  programmeCode?: string | null;
  academicYear?: string | null;
  bankName?: string | null;
  accountHolder?: string | null;
  accountNumberLast4?: string | null;
  branchCode?: string | null;
  currency?: string | null;
  openingBalance?: number | null;
};

async function assertManager(ctx: Ctx) {
  const scope = await resolveScope(ctx);
  if (!scope.isAdmin)
    throw new Error("Only the bursary finance office can manage escrow accounts.");
  return scope;
}

export async function saveProgrammeAccount(ctx: Ctx, input: ProgrammeAccountInput) {
  await assertManager(ctx);
  if (!input.name?.trim()) throw new Error("Give the escrow account a name.");
  if (!input.funderId) throw new Error("Choose the funder this escrow account belongs to.");
  const db = await admin();

  const payload = {
    name: input.name.trim().slice(0, 160),
    purpose: input.purpose?.trim() || null,
    funder_id: input.funderId,
    university_id: input.universityId || null,
    programme_code: input.programmeCode?.trim() || null,
    academic_year: input.academicYear?.trim() || null,
    bank_name: input.bankName?.trim() || null,
    account_holder: input.accountHolder?.trim() || null,
    account_number_last4: (input.accountNumberLast4 ?? "").replace(/\D/g, "").slice(-4) || null,
    branch_code: input.branchCode?.trim() || null,
    currency: input.currency?.trim() || "ZAR",
    opening_balance: Number(input.openingBalance ?? 0) || 0,
  };

  if (input.id) {
    const existing = await db
      .from("pay_escrow_accounts")
      .select("status")
      .eq("id", input.id)
      .maybeSingle();
    if (existing.data?.status === "closed")
      throw new Error("A closed escrow account can no longer be edited.");
    const { error } = await db.from("pay_escrow_accounts").update(payload).eq("id", input.id);
    if (error) throw new Error(error.message);
    await logEvent(db, input.id, ctx.userId, "account_updated", payload);
    return { id: input.id };
  }

  const { data, error } = await db
    .from("pay_escrow_accounts")
    .insert({ ...payload, status: "draft", created_by: ctx.userId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await logEvent(db, data.id, ctx.userId, "account_created", payload);
  return { id: data.id as string };
}

export async function submitProgrammeAccount(ctx: Ctx, accountId: string) {
  await assertManager(ctx);
  const db = await admin();
  const acc = await db.from("pay_escrow_accounts").select("*").eq("id", accountId).maybeSingle();
  if (!acc.data) throw new Error("That escrow account could not be found.");
  if (!["draft", "rejected"].includes(acc.data.status))
    throw new Error("Only a draft account can be submitted for verification.");
  if (!acc.data.bank_name || !acc.data.account_number_last4)
    throw new Error("Add the bank name and the last four digits of the account before submitting.");

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: "pending_approval",
      submitted_by: ctx.userId,
      submitted_at: new Date().toISOString(),
    })
    .eq("id", accountId);
  if (error) throw new Error(error.message);
  await logEvent(db, accountId, ctx.userId, "submitted_for_verification", {});
  return { ok: true };
}

export async function decideProgrammeAccount(
  ctx: Ctx,
  input: { accountId: string; decision: "activate" | "reject"; notes: string },
) {
  await assertManager(ctx);
  const isApprover = (await role(ctx, "super_admin")) || (await role(ctx, "finance_officer"));
  if (!isApprover)
    throw new Error("Only a finance officer or super admin can activate an escrow account.");
  const db = await admin();
  const acc = await db
    .from("pay_escrow_accounts")
    .select("*")
    .eq("id", input.accountId)
    .maybeSingle();
  if (!acc.data) throw new Error("That escrow account could not be found.");
  if (acc.data.status !== "pending_approval")
    throw new Error("This account is not awaiting verification.");
  if (acc.data.submitted_by === ctx.userId && !(await role(ctx, "super_admin"))) {
    await db.from("pay_exceptions").insert({
      scope: "escrow",
      escrow_account_id: input.accountId,
      code: "self_activation_blocked",
      reason: "The person who submitted this escrow account tried to activate it themselves.",
      actor_id: ctx.userId,
    });
    throw new Error(
      "You cannot activate an escrow account you submitted. A second approver must review it.",
    );
  }
  if (input.decision === "reject" && (input.notes ?? "").trim().length < 10)
    throw new Error("Give a written reason of at least 10 characters when rejecting an account.");

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: input.decision === "activate" ? "approved" : "rejected",
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
      decision_notes: input.notes?.trim() || null,
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);
  await logEvent(
    db,
    input.accountId,
    ctx.userId,
    input.decision === "activate" ? "account_activated" : "account_rejected",
    {
      notes: input.notes ?? "",
    },
  );
  return { ok: true };
}

export async function setProgrammeAccountSuspension(
  ctx: Ctx,
  input: { accountId: string; suspend: boolean; reason: string },
) {
  await assertManager(ctx);
  if (input.suspend && (input.reason ?? "").trim().length < 5)
    throw new Error("Give a reason for suspending this escrow account.");
  const db = await admin();
  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: input.suspend ? "suspended" : "approved",
      decision_notes: input.reason?.trim() || null,
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);
  if (input.suspend) {
    await db.from("pay_exceptions").insert({
      scope: "escrow",
      escrow_account_id: input.accountId,
      code: "escrow_suspended",
      reason: input.reason,
      actor_id: ctx.userId,
    });
  }
  await logEvent(
    db,
    input.accountId,
    ctx.userId,
    input.suspend ? "account_suspended" : "account_reinstated",
    {
      reason: input.reason ?? "",
    },
  );
  return { ok: true };
}

export async function depositToEscrow(
  ctx: Ctx,
  input: {
    accountId: string;
    amount: number;
    reference?: string | null;
    description?: string | null;
  },
) {
  await assertManager(ctx);
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0)
    throw new Error("Enter a deposit amount greater than zero.");
  const db = await admin();
  const acc = await db
    .from("pay_escrow_accounts")
    .select("status, name")
    .eq("id", input.accountId)
    .maybeSingle();
  if (!acc.data) throw new Error("That escrow account could not be found.");
  if (acc.data.status !== "approved")
    throw new Error("Deposits can only be recorded against an active escrow account.");

  const { error } = await db.from("pay_escrow_ledger").insert({
    account_id: input.accountId,
    entry_type: "deposit",
    amount,
    reference: input.reference?.trim() || null,
    description: input.description?.trim() || "Funder deposit",
    created_by: ctx.userId,
  });
  if (error) throw new Error(error.message);
  await logEvent(db, input.accountId, ctx.userId, "deposit_recorded", {
    amount,
    reference: input.reference ?? "",
  });
  return { ok: true, balances: await balances(db, input.accountId) };
}

export async function closeProgrammeAccount(
  ctx: Ctx,
  input: { accountId: string; reason: string },
) {
  await assertManager(ctx);
  if ((input.reason ?? "").trim().length < 5)
    throw new Error("Give a reason for closing this escrow account.");
  const db = await admin();

  const open = await db
    .from("pay_student_payouts")
    .select("id", { count: "exact", head: true })
    .eq("escrow_account_id", input.accountId)
    .in("status", ["awaiting_verification", "ready", "reserved", "processing", "on_hold"]);
  if ((open.count ?? 0) > 0)
    throw new Error(
      `This account still has ${open.count} payment(s) in progress. Close them first.`,
    );

  const unsettled = await db
    .from("pay_student_payouts")
    .select("id", { count: "exact", head: true })
    .eq("escrow_account_id", input.accountId)
    .in("settlement_status", ["sent_to_bank"]);
  if ((unsettled.count ?? 0) > 0)
    throw new Error(`${unsettled.count} payment(s) are still unreconciled with the bank.`);

  const bal = await balances(db, input.accountId);
  if (Math.abs(bal.available) > 0.009 || bal.reserved > 0.009)
    throw new Error("The account balance must be nil before it can be closed.");

  const { error } = await db
    .from("pay_escrow_accounts")
    .update({
      status: "closed",
      closed_at: new Date().toISOString(),
      closed_by: ctx.userId,
      close_reason: input.reason.trim(),
    })
    .eq("id", input.accountId);
  if (error) throw new Error(error.message);
  await logEvent(db, input.accountId, ctx.userId, "account_closed", { reason: input.reason });
  return { ok: true };
}

/* -------------------------- Shared helpers ------------------------------- */

/** The active escrow account covering a funder / university / programme. */
export async function resolveProgrammeAccount(
  db: SupabaseClient<Database>,
  input: { funderId?: string | null; universityId?: string | null; programmeCode?: string | null },
) {
  const { data } = await db
    .from("pay_escrow_accounts")
    .select("id, name, status, funder_id, university_id, programme_code")
    .eq("status", "approved")
    .limit(200);
  const rows = data ?? [];
  const score = (r: (typeof rows)[number]) => {
    if (input.funderId && r.funder_id && r.funder_id !== input.funderId) return -1;
    if (input.universityId && r.university_id && r.university_id !== input.universityId) return -1;
    if (input.programmeCode && r.programme_code && r.programme_code !== input.programmeCode)
      return -1;
    return (
      (r.funder_id === input.funderId ? 4 : 0) +
      (r.university_id === input.universityId ? 2 : 0) +
      (r.programme_code === input.programmeCode ? 1 : 0)
    );
  };
  const best = rows
    .map((r) => ({ r, s: score(r) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)[0];
  return best?.r ?? null;
}

export async function accountBalances(db: SupabaseClient<Database>, accountId: string) {
  return balances(db, accountId);
}

export { assertVisible };
