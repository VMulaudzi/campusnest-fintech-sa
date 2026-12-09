/**
 * Grow-Link Pay — merchant bulk upload (server).
 *
 * Merchants are matched on merchant code, then on the linked residence, then
 * on the name, so a corrected file updates rather than duplicates.
 */
import {
  validateMerchantRow,
  type CleanMerchantRow,
  type MerchantApplyResult,
  type MerchantPreviewResult,
  type MerchantPreviewRow,
  type MerchantRowInput,
  type MerchantType,
} from "@/lib/pay-merchant-upload";
import { assertPayUploadAccess } from "@/lib/pay-bulk-upload.server";
import type { Tables } from "@/integrations/supabase/types";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const norm = (v: string | null | undefined) => (v ?? "").toLowerCase().trim();

type MerchantLookup = Pick<
  Tables<"pay_merchants">,
  | "id"
  | "merchant_code"
  | "name"
  | "accommodation_id"
  | "contact_name"
  | "contact_email"
  | "contact_phone"
>;
type AccommodationLookup = Pick<
  Tables<"accommodations">,
  "id" | "name" | "owner_company" | "contact_email" | "contact_phone"
>;
type Lookups = {
  merchants: MerchantLookup[];
  accommodations: AccommodationLookup[];
  reservedCodes: Set<string>;
};

async function loadLookups(): Promise<Lookups> {
  const db = await admin();
  const [merchants, accommodations] = await Promise.all([
    db
      .from("pay_merchants")
      .select(
        "id, merchant_code, name, accommodation_id, contact_name, contact_email, contact_phone",
      ),
    db.from("accommodations").select("id, name, owner_company, contact_email, contact_phone"),
  ]);
  if (merchants.error) throw new Error(merchants.error.message);
  if (accommodations.error) throw new Error(accommodations.error.message);
  return {
    merchants: merchants.data ?? [],
    accommodations: accommodations.data ?? [],
    reservedCodes: new Set<string>(),
  };
}

const PREFIX: Record<MerchantType, string> = {
  accommodation_provider: "ACC",
  university: "UNI",
  other: "MER",
};

/** Build a stable merchant code from the registered residence / merchant name. */
function generateCode(l: Lookups, row: CleanMerchantRow) {
  const base = (row.residenceName ?? row.name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 16);
  const prefix = PREFIX[row.merchantType] ?? "MER";
  const taken = new Set(l.merchants.map((m) => norm(m.merchant_code)));
  for (const code of l.reservedCodes) taken.add(norm(code));
  let code = `${prefix}-${base || "MERCHANT"}`;
  let n = 2;
  while (taken.has(norm(code))) code = `${prefix}-${base || "MERCHANT"}-${n++}`;
  l.reservedCodes.add(code);
  return code;
}

function resolve(l: Lookups, row: CleanMerchantRow) {
  const accommodation = row.residenceName
    ? (l.accommodations.find((a) => norm(a.name) === norm(row.residenceName)) ?? null)
    : null;

  const byCode = row.merchantCode
    ? l.merchants.find((m) => norm(m.merchant_code) === norm(row.merchantCode))
    : null;
  const byResidence =
    !byCode && accommodation
      ? l.merchants.find((m) => m.accommodation_id === accommodation.id)
      : null;
  // Only fall back to the name when the row names no residence — otherwise a
  // merchant trading at another residence under the same name gets hijacked.
  const byName =
    !byCode && !byResidence && !accommodation
      ? l.merchants.find((m) => norm(m.name) === norm(row.name))
      : null;

  const existing = byCode ?? byResidence ?? byName ?? null;
  const matchedOn = byCode ? "merchant code" : byResidence ? "residence" : byName ? "name" : null;
  return { accommodation, existing, matchedOn };
}

/** The code on the file wins; otherwise keep the registered one or generate it. */
function resolveCode(l: Lookups, row: CleanMerchantRow, existing: MerchantLookup | null) {
  if (row.merchantCode) return { value: row.merchantCode, source: "from the file" };
  if (existing?.merchant_code)
    return {
      value: existing.merchant_code as string,
      source: "pulled from the merchant registration",
    };
  return { value: generateCode(l, row), source: "generated from the residence registration" };
}

/** Contact details are pulled from the residence / merchant registration. */
function resolveContact(
  row: CleanMerchantRow,
  accommodation: AccommodationLookup | null,
  existing: MerchantLookup | null,
) {
  const name = row.contactName ?? existing?.contact_name ?? accommodation?.owner_company ?? null;
  const email = row.contactEmail ?? existing?.contact_email ?? accommodation?.contact_email ?? null;
  const phone = row.contactPhone ?? existing?.contact_phone ?? accommodation?.contact_phone ?? null;
  const typed = !!(row.contactName || row.contactEmail || row.contactPhone);
  const pulled = !!(name || email || phone);
  return {
    name,
    email,
    phone,
    source: typed ? "from the file" : pulled ? "pulled from the registration" : null,
  };
}

function previewRow(l: Lookups, input: MerchantRowInput, index: number): MerchantPreviewRow {
  const { row, errors, warnings } = validateMerchantRow(input, index);
  const sourceRow = input.sourceRow ?? index + 2;

  if (!row) {
    return {
      sourceRow,
      name: String(input["name"] ?? "(no name)"),
      merchantCode: null,
      merchantCodeSource: null,
      merchantType: String(input["merchantType"] ?? ""),
      residence: (input["residenceName"] as string) ?? null,
      contact: null,
      contactSource: null,
      action: "create",
      matchedOn: null,
      bankSummary: "—",
      errors,
      warnings,
    };
  }

  const { accommodation, existing, matchedOn } = resolve(l, row);
  const notes = [...warnings];
  if (row.residenceName && !accommodation)
    notes.push({
      field: "Residence Name",
      message: `"${row.residenceName}" does not match a residence — the merchant will be created without a residence link.`,
    });

  const code = resolveCode(l, row, existing);
  const contact = resolveContact(row, accommodation, existing);
  if (!contact.name && !contact.email && !contact.phone)
    notes.push({
      field: "Contact",
      message: accommodation
        ? `${accommodation.name} has no contact details on its registration, so nothing could be pulled.`
        : "No contact details could be pulled — register the residence or type the contact into the file.",
    });

  return {
    sourceRow,
    name: row.name,
    merchantCode: code.value,
    merchantCodeSource: code.source,
    merchantType: row.merchantType,
    residence: row.residenceName,
    contact: contact.name ?? contact.email ?? contact.phone,
    contactSource: contact.source,
    action: existing ? "update" : "create",
    matchedOn,
    bankSummary:
      row.bankName && row.accountNumberLast4
        ? `${row.bankName} ••••${row.accountNumberLast4} (${row.bankStatus})`
        : "No banking details",
    errors,
    warnings: notes,
  };
}

export async function previewMerchantUpload(
  ctx: Ctx,
  input: { rows: MerchantRowInput[] },
): Promise<MerchantPreviewResult> {
  await assertPayUploadAccess(ctx);
  const l = await loadLookups();
  const rows = input.rows.map((r, i) => previewRow(l, r, i));
  return {
    rows,
    total: rows.length,
    blocked: rows.filter((r) => r.errors.length).length,
    warned: rows.filter((r) => !r.errors.length && r.warnings.length).length,
    ready: rows.filter((r) => !r.errors.length && !r.warnings.length).length,
  };
}

export async function applyMerchantUpload(
  ctx: Ctx,
  input: { rows: MerchantRowInput[] },
): Promise<MerchantApplyResult> {
  await assertPayUploadAccess(ctx);
  const db = await admin();
  const l = await loadLookups();

  const result: MerchantApplyResult = { created: 0, updated: 0, skipped: 0, errors: [] };

  for (let i = 0; i < input.rows.length; i++) {
    const raw = input.rows[i]!;
    const { row, errors } = validateMerchantRow(raw, i);
    const sourceRow = raw.sourceRow ?? i + 2;
    if (!row) {
      errors.forEach((e) =>
        result.errors.push({ row: sourceRow, field: e.field, message: e.message }),
      );
      result.skipped++;
      continue;
    }

    const { accommodation, existing } = resolve(l, row);
    const code = resolveCode(l, row, existing);
    const contact = resolveContact(row, accommodation, existing);
    const payload = {
      merchant_code: code.value,
      name: row.name,
      merchant_type: row.merchantType,
      accommodation_id: accommodation?.id ?? null,
      contact_name: contact.name,
      contact_email: contact.email,
      contact_phone: contact.phone,
      bank_name: row.bankName,
      account_holder: row.accountHolder,
      account_number_last4: row.accountNumberLast4,
      branch_code: row.branchCode,
      bank_reference: row.bankReference,
      bank_status: row.bankStatus,
      status: row.status,
      notes: row.notes,
    };

    if (existing) {
      const res = await db.from("pay_merchants").update(payload).eq("id", existing.id);
      if (res.error) {
        result.errors.push({ row: sourceRow, field: "Merchant", message: res.error.message });
        result.skipped++;
      } else result.updated++;
    } else {
      const res = await db
        .from("pay_merchants")
        .insert({ ...payload, created_by: ctx.userId })
        .select(
          "id, merchant_code, name, accommodation_id, contact_name, contact_email, contact_phone",
        )
        .single();
      if (res.error) {
        result.errors.push({ row: sourceRow, field: "Merchant", message: res.error.message });
        result.skipped++;
      } else {
        l.merchants.push(res.data);
        result.created++;
      }
    }
  }

  return result;
}
