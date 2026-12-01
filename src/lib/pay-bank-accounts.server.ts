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

type Ctx = { supabase: any; userId: string; claims?: { email?: string } | null };

export const BANK_ACCOUNT_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];

export type BankStatus = "pending" | "verified" | "rejected";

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

const isComplete = (r: { bank_name?: any; account_holder?: any; account_number_last4?: any }) =>
  !!(r.bank_name && r.account_holder && r.account_number_last4);

export async function loadBankAccounts(ctx: Ctx): Promise<BankAccountsOverview> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_ACCOUNT_ROLES);

  const [partnersRes, escrowRes, merchantRes] = await Promise.all([
    ctx.supabase.from("pay_bank_partners").select("id, partner_name, mode, status, is_active"),
    ctx.supabase
      .from("pay_escrow_accounts")
      .select("id, name, purpose, category, bank_name, account_holder, account_number_last4, branch_code, bank_status, bank_partner_id, bank_verified_at, funders(name), universities(name)")
      .order("name"),
    ctx.supabase
      .from("pay_merchants")
      .select("id, name, merchant_code, merchant_type, bank_name, account_holder, account_number_last4, branch_code, bank_status, bank_partner_id, bank_verified_at")
      .order("name"),
  ]);

  if (partnersRes.error) throw new Error(partnersRes.error.message);
  if (escrowRes.error) throw new Error(escrowRes.error.message);
  if (merchantRes.error) throw new Error(merchantRes.error.message);

  const partners = (partnersRes.data ?? []).map((p: any) => ({
    id: p.id,
    partnerName: p.partner_name,
    mode: p.mode,
    status: p.status,
    isActive: !!p.is_active,
  }));
  const active = partners.find((p: any) => p.isActive) ?? null;
  const partnerName = (id: string | null) => partners.find((p: any) => p.id === id)?.partnerName ?? null;

  const escrow: BankAccountRow[] = (escrowRes.data ?? []).map((r: any) => ({
    kind: "escrow",
    id: r.id,
    name: r.name,
    subtitle: [r.funders?.name, r.universities?.name, r.category].filter(Boolean).join(" · ") || null,
    bankName: r.bank_name ?? null,
    accountHolder: r.account_holder ?? null,
    accountNumberLast4: r.account_number_last4 ?? null,
    branchCode: r.branch_code ?? null,
    bankStatus: (r.bank_status ?? "pending") as BankStatus,
    bankPartnerId: r.bank_partner_id ?? null,
    bankPartnerName: partnerName(r.bank_partner_id ?? null),
    verifiedAt: r.bank_verified_at ?? null,
    complete: isComplete(r),
  }));

  const merchants: BankAccountRow[] = (merchantRes.data ?? []).map((r: any) => ({
    kind: "merchant",
    id: r.id,
    name: r.name,
    subtitle: [r.merchant_code, r.merchant_type].filter(Boolean).join(" · ") || null,
    bankName: r.bank_name ?? null,
    accountHolder: r.account_holder ?? null,
    accountNumberLast4: r.account_number_last4 ?? null,
    branchCode: r.branch_code ?? null,
    bankStatus: (r.bank_status ?? "pending") as BankStatus,
    bankPartnerId: r.bank_partner_id ?? null,
    bankPartnerName: partnerName(r.bank_partner_id ?? null),
    verifiedAt: r.bank_verified_at ?? null,
    complete: isComplete(r),
  }));

  const all = [...escrow, ...merchants];
  return {
    partners,
    activePartnerId: active?.id ?? null,
    settlementMode: active && active.status === "connected" && active.mode === "live" ? "live" : "simulated",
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
      bank_verified_at: null,
      bank_verified_by: null,
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);

  return readOne(ctx, input.kind, input.id);
}

export async function setBankAccountStatus(
  ctx: Ctx,
  input: { kind: "escrow" | "merchant"; id: string; status: BankStatus },
): Promise<BankAccountRow> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_ACCOUNT_ROLES);

  const row = await readOne(ctx, input.kind, input.id);
  if (input.status === "verified" && !row.complete)
    throw new Error("Add the bank, account holder and account number before marking this account verified.");

  const { error } = await ctx.supabase
    .from(table(input.kind))
    .update({
      bank_status: input.status,
      bank_verified_at: input.status === "verified" ? new Date().toISOString() : null,
      bank_verified_by: input.status === "verified" ? ctx.userId : null,
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);

  return readOne(ctx, input.kind, input.id);
}

async function readOne(ctx: Ctx, kind: "escrow" | "merchant", id: string): Promise<BankAccountRow> {
  const { data, error } = await ctx.supabase
    .from(table(kind))
    .select("id, name, bank_name, account_holder, account_number_last4, branch_code, bank_status, bank_partner_id, bank_verified_at")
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
    bankStatus: (data.bank_status ?? "pending") as BankStatus,
    bankPartnerId: data.bank_partner_id ?? null,
    bankPartnerName: null,
    verifiedAt: data.bank_verified_at ?? null,
    complete: isComplete(data),
  };
}
