/**
 * Grow-Link Pay — real bank accounts behind escrow accounts and merchants.
 *
 * The banking partner page says *who* executes settlement. This module says
 * *which account* each escrow pot pays from and each merchant is paid into.
 * A release can only leave simulated mode when the partner is live and both
 * sides of the payment have a verified account on file.
 */
import { assertAnyRole } from "@/lib/authz";
import type { AppRole } from "@/lib/rbac";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

export const BANK_ACCOUNT_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];

export type BankStatus = "pending" | "verified" | "rejected";
export type BankReviewStatus = "rejected";

export type BankAccountRow = {
  kind: "escrow" | "merchant";
  id: string;
  name: string;
  subtitle: string | null;
  bankName: string | null;
  accountHolder: string | null;
  accountNumberLast4: string | null;
  branchCode: string | null;
  bankStatus: BankStatus;
  bankPartnerId: string | null;
  bankPartnerName: string | null;
  verifiedAt: string | null;
  complete: boolean;
};

export type BankAccountsOverview = {
  partners: { id: string; partnerName: string; mode: string; status: string; isActive: boolean }[];
  activePartnerId: string | null;
  settlementMode: "simulated" | "live";
  escrow: BankAccountRow[];
  merchants: BankAccountRow[];
  totals: { accounts: number; verified: number; missing: number };
};

export type BankAccountInput = {
  kind: "escrow" | "merchant";
  id: string;
  bankName: string | null;
  accountHolder: string | null;
  /** Full number is never stored — only the last four digits are kept. */
  accountNumber: string | null;
  branchCode: string | null;
  bankPartnerId: string | null;
};

const last4 = (v: string | null) => {
  const digits = (v ?? "").replace(/\D/g, "");
  return digits ? digits.slice(-4) : null;
};

const isComplete = (r: {
  bank_name?: string | null;
  account_holder?: string | null;
  account_number_last4?: string | null;
}) => !!(r.bank_name && r.account_holder && r.account_number_last4);

function parseBankStatus(
  status: string | null,
  verificationReference: string | null,
  verifiedAt: string | null,
  verifiedBy: string | null,
): BankStatus {
  switch (status) {
    case null:
      return "pending";
    case "pending":
    case "rejected":
      return status;
    case "verified":
      return verificationReference && verifiedAt && verifiedBy ? "verified" : "pending";
    default:
      throw new Error(`Unexpected bank account status: ${status}`);
  }
}

export async function loadBankAccounts(ctx: Ctx): Promise<BankAccountsOverview> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_ACCOUNT_ROLES);

  const [partnersRes, escrowRes, merchantRes] = await Promise.all([
    ctx.supabase.from("pay_bank_partners").select("id, partner_name, mode, status, is_active"),
    ctx.supabase
      .from("pay_escrow_accounts")
      .select(
        "id, name, purpose, category, bank_name, account_holder, account_number_last4, branch_code, bank_status, bank_verification_reference, bank_partner_id, bank_verified_at, bank_verified_by, funders(name), universities(name)",
      )
      .order("name"),
    ctx.supabase
      .from("pay_merchants")
      .select(
        "id, name, merchant_code, merchant_type, bank_name, account_holder, account_number_last4, branch_code, bank_status, bank_verification_reference, bank_partner_id, bank_verified_at, bank_verified_by",
      )
      .order("name"),
  ]);

  if (partnersRes.error) throw new Error(partnersRes.error.message);
  if (escrowRes.error) throw new Error(escrowRes.error.message);
  if (merchantRes.error) throw new Error(merchantRes.error.message);

  const partners = (partnersRes.data ?? []).map((p) => ({
    id: p.id,
    partnerName: p.partner_name,
    mode: p.mode,
    status: p.status,
    isActive: !!p.is_active,
  }));
  const active = partners.find((p) => p.isActive) ?? null;
  const partnerName = (id: string | null) => partners.find((p) => p.id === id)?.partnerName ?? null;

  const escrow: BankAccountRow[] = (escrowRes.data ?? []).map((r) => ({
    kind: "escrow",
    id: r.id,
    name: r.name,
    subtitle:
      [r.funders?.name, r.universities?.name, r.category].filter(Boolean).join(" · ") || null,
    bankName: r.bank_name ?? null,
    accountHolder: r.account_holder ?? null,
    accountNumberLast4: r.account_number_last4 ?? null,
    branchCode: r.branch_code ?? null,
    bankStatus: parseBankStatus(
      r.bank_status,
      r.bank_verification_reference,
      r.bank_verified_at,
      r.bank_verified_by,
    ),
    bankPartnerId: r.bank_partner_id ?? null,
    bankPartnerName: partnerName(r.bank_partner_id ?? null),
    verifiedAt: r.bank_verified_at ?? null,
    complete: isComplete(r),
  }));

  const merchants: BankAccountRow[] = (merchantRes.data ?? []).map((r) => ({
    kind: "merchant",
    id: r.id,
    name: r.name,
    subtitle: [r.merchant_code, r.merchant_type].filter(Boolean).join(" · ") || null,
    bankName: r.bank_name ?? null,
    accountHolder: r.account_holder ?? null,
    accountNumberLast4: r.account_number_last4 ?? null,
    branchCode: r.branch_code ?? null,
    bankStatus: parseBankStatus(
      r.bank_status,
      r.bank_verification_reference,
      r.bank_verified_at,
      r.bank_verified_by,
    ),
    bankPartnerId: r.bank_partner_id ?? null,
    bankPartnerName: partnerName(r.bank_partner_id ?? null),
    verifiedAt: r.bank_verified_at ?? null,
    complete: isComplete(r),
  }));

  const all = [...escrow, ...merchants];
  return {
    partners,
    activePartnerId: active?.id ?? null,
    settlementMode:
      active && active.status === "connected" && active.mode === "live" ? "live" : "simulated",
    escrow,
    merchants,
    totals: {
      accounts: all.length,
      verified: all.filter((r) => r.bankStatus === "verified").length,
      missing: all.filter((r) => !r.complete).length,
    },
  };
}

function table(kind: "escrow" | "merchant") {
  return kind === "escrow" ? "pay_escrow_accounts" : "pay_merchants";
}

export async function saveBankAccount(ctx: Ctx, input: BankAccountInput): Promise<BankAccountRow> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_ACCOUNT_ROLES);

  const bankName = (input.bankName ?? "").trim();
  const holder = (input.accountHolder ?? "").trim();
  const branch = (input.branchCode ?? "").replace(/\s/g, "");
  const tail = last4(input.accountNumber ?? null);

  if (!bankName) throw new Error("Choose the bank this account is held with.");
  if (!holder) throw new Error("Enter the name the account is held in.");
  if (!tail) throw new Error("Enter the account number.");
  if (branch && !/^\d{4,6}$/.test(branch)) throw new Error("A branch code is four to six digits.");

  // Any change to the numbers puts the account back in the queue for checking.
  const { error } = await ctx.supabase
    .from(table(input.kind))
    .update({
      bank_name: bankName,
      account_holder: holder,
      account_number_last4: tail,
      branch_code: branch || null,
      bank_partner_id: input.bankPartnerId || null,
      bank_status: "pending",
      bank_verification_reference: null,
      bank_verified_at: null,
      bank_verified_by: null,
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);

  return readOne(ctx, input.kind, input.id);
}

export async function setBankAccountStatus(
  ctx: Ctx,
  input: { kind: "escrow" | "merchant"; id: string; status: BankReviewStatus },
): Promise<BankAccountRow> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_ACCOUNT_ROLES);

  const { error } = await ctx.supabase
    .from(table(input.kind))
    .update({
      bank_status: input.status,
      bank_verification_reference: null,
      bank_verified_at: null,
      bank_verified_by: null,
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);

  return readOne(ctx, input.kind, input.id);
}

async function readOne(ctx: Ctx, kind: "escrow" | "merchant", id: string): Promise<BankAccountRow> {
  const { data, error } = await ctx.supabase
    .from(table(kind))
    .select(
      "id, name, bank_name, account_holder, account_number_last4, branch_code, bank_status, bank_verification_reference, bank_partner_id, bank_verified_at, bank_verified_by",
    )
    .eq("id", id)
    .single();
  if (error) throw new Error(error.message);
  return {
    kind,
    id: data.id,
    name: data.name,
    subtitle: null,
    bankName: data.bank_name ?? null,
    accountHolder: data.account_holder ?? null,
    accountNumberLast4: data.account_number_last4 ?? null,
    branchCode: data.branch_code ?? null,
    bankStatus: parseBankStatus(
      data.bank_status,
      data.bank_verification_reference,
      data.bank_verified_at,
      data.bank_verified_by,
    ),
    bankPartnerId: data.bank_partner_id ?? null,
    bankPartnerName: null,
    verifiedAt: data.bank_verified_at ?? null,
    complete: isComplete(data),
  };
}
