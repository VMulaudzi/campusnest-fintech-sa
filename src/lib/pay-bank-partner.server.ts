/**
 * Grow-Link Pay — banking partner connection.
 *
 * Records which banking / payment-services partner will execute settlement for
 * Pay releases. Until a partner is connected in `live` mode, every release is
 * marked as sent to the partner but the transfer itself is simulated.
 */
import { assertAnyRole } from "@/lib/authz";
import type { AppRole } from "@/lib/rbac";
import type { Tables } from "@/integrations/supabase/types";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

export const BANK_PARTNER_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];

export type BankPartnerMode = "simulated" | "live";
export type BankPartnerStatus = "not_connected" | "pending" | "connected" | "suspended";

export type BankPartner = {
  id: string;
  partnerName: string;
  mode: BankPartnerMode;
  status: BankPartnerStatus;
  contactName: string | null;
  contactEmail: string | null;
  apiBaseUrl: string | null;
  settlementAccountLast4: string | null;
  notes: string | null;
  lastTestedAt: string | null;
  lastTestResult: string | null;
  isActive: boolean;
  createdAt: string;
};

export type BankPartnerInput = {
  id?: string | null;
  partnerName: string;
  mode: BankPartnerMode;
  status: BankPartnerStatus;
  contactName?: string | null;
  contactEmail?: string | null;
  apiBaseUrl?: string | null;
  settlementAccountLast4?: string | null;
  notes?: string | null;
};

export type BankPartnerOverview = {
  partners: BankPartner[];
  activePartner: BankPartner | null;
  settlementMode: BankPartnerMode;
  pendingReleases: number;
  settledThisMonth: number;
};

function parseBankPartnerMode(value: string): BankPartnerMode {
  if (value === "simulated" || value === "live") return value;
  throw new Error(`Unexpected banking partner mode: ${value}`);
}

function parseBankPartnerStatus(value: string): BankPartnerStatus {
  if (
    value === "not_connected" ||
    value === "pending" ||
    value === "connected" ||
    value === "suspended"
  )
    return value;
  throw new Error(`Unexpected banking partner status: ${value}`);
}

const map = (r: Tables<"pay_bank_partners">): BankPartner => ({
  id: r.id,
  partnerName: r.partner_name,
  mode: parseBankPartnerMode(r.mode),
  status: parseBankPartnerStatus(r.status),
  contactName: r.contact_name ?? null,
  contactEmail: r.contact_email ?? null,
  apiBaseUrl: r.api_base_url ?? null,
  settlementAccountLast4: r.settlement_account_last4 ?? null,
  notes: r.notes ?? null,
  lastTestedAt: r.last_tested_at ?? null,
  lastTestResult: r.last_test_result ?? null,
  isActive: !!r.is_active,
  createdAt: r.created_at,
});

export async function loadBankPartners(ctx: Ctx): Promise<BankPartnerOverview> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_PARTNER_ROLES);

  const { data, error } = await ctx.supabase
    .from("pay_bank_partners")
    .select("*")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);

  const partners: BankPartner[] = (data ?? []).map(map);
  const activePartner = partners.find((p) => p.isActive) ?? null;

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [pending, settled] = await Promise.all([
    ctx.supabase
      .from("pay_student_payouts")
      .select("id", { count: "exact", head: true })
      .in("status", ["reserved", "released"]),
    ctx.supabase
      .from("pay_student_payouts")
      .select("id", { count: "exact", head: true })
      .eq("status", "settled")
      .gte("updated_at", monthStart.toISOString()),
  ]);
  if (pending.error) throw new Error(pending.error.message);
  if (settled.error) throw new Error(settled.error.message);

  return {
    partners,
    activePartner,
    settlementMode: activePartner?.status === "connected" ? activePartner.mode : "simulated",
    pendingReleases: pending.count ?? 0,
    settledThisMonth: settled.count ?? 0,
  };
}

export async function saveBankPartner(ctx: Ctx, input: BankPartnerInput): Promise<BankPartner> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_PARTNER_ROLES);

  const name = (input.partnerName ?? "").trim();
  if (!name) throw new Error("Give the banking partner a name.");
  const email = (input.contactEmail ?? "").trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new Error("Enter a valid contact email address.");
  const url = (input.apiBaseUrl ?? "").trim();
  if (url && !/^https:\/\//i.test(url))
    throw new Error("The service address must start with https://");
  const last4 = (input.settlementAccountLast4 ?? "").trim();
  if (last4 && !/^\d{4}$/.test(last4))
    throw new Error("Enter the last four digits of the settlement account.");
  if (input.mode === "live" && input.status === "connected" && !url) {
    throw new Error("A live connection needs the partner's secure service address.");
  }

  const row = {
    partner_name: name,
    mode: input.mode,
    status: input.status,
    contact_name: (input.contactName ?? "").trim() || null,
    contact_email: email || null,
    api_base_url: url || null,
    settlement_account_last4: last4 || null,
    notes: (input.notes ?? "").trim() || null,
  };

  const q = input.id
    ? ctx.supabase.from("pay_bank_partners").update(row).eq("id", input.id).select("*").single()
    : ctx.supabase
        .from("pay_bank_partners")
        .insert({ ...row, created_by: ctx.userId })
        .select("*")
        .single();

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return map(data);
}

/** Makes one partner the settlement route; all others are stood down. */
export async function activateBankPartner(ctx: Ctx, partnerId: string): Promise<BankPartner> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_PARTNER_ROLES);

  const { data: partner, error: readErr } = await ctx.supabase
    .from("pay_bank_partners")
    .select("*")
    .eq("id", partnerId)
    .single();
  if (readErr) throw new Error(readErr.message);
  if (partner.status !== "connected")
    throw new Error("Connect the partner before making it the settlement route.");

  const { error: clearErr } = await ctx.supabase
    .from("pay_bank_partners")
    .update({ is_active: false })
    .neq("id", partnerId);
  if (clearErr) throw new Error(clearErr.message);

  const { data, error } = await ctx.supabase
    .from("pay_bank_partners")
    .update({ is_active: true })
    .eq("id", partnerId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}

/**
 * Checks the partner connection. A simulated partner always reports ready; a
 * live partner is reached over https and the response status is recorded.
 */
export async function testBankPartner(ctx: Ctx, partnerId: string): Promise<BankPartner> {
  await assertAnyRole(ctx.supabase, ctx.userId, BANK_PARTNER_ROLES);

  const { data: partner, error: readErr } = await ctx.supabase
    .from("pay_bank_partners")
    .select("*")
    .eq("id", partnerId)
    .single();
  if (readErr) throw new Error(readErr.message);

  let result: string;
  if (partner.mode !== "live") {
    result = "Simulated partner — releases are recorded and marked as sent, no money moves.";
  } else if (!partner.api_base_url) {
    result = "No secure service address on file, so the connection could not be checked.";
  } else {
    try {
      const res = await fetch(partner.api_base_url, { method: "GET" });
      result = res.ok
        ? `Reached the partner service (status ${res.status}).`
        : `The partner service answered with status ${res.status}.`;
    } catch (error: unknown) {
      result = `Could not reach the partner service: ${
        error instanceof Error ? error.message : "no response"
      }.`;
    }
  }

  const { data, error } = await ctx.supabase
    .from("pay_bank_partners")
    .update({ last_tested_at: new Date().toISOString(), last_test_result: result })
    .eq("id", partnerId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return map(data);
}
