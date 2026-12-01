/**
 * Grow-Link Pay — merchant (accommodation provider / institution) bulk upload.
 *
 * Shared by the browser and the server so a file is checked the same way in
 * both places. One row = one merchant with its profile and banking details.
 */

export const MERCHANT_TYPES = ["accommodation_provider", "university", "other"] as const;
export const MERCHANT_BANK_STATUSES = ["pending", "verified", "failed"] as const;
export const MERCHANT_STATUSES = ["active", "suspended", "closed"] as const;

export const MERCHANT_HEADERS = [
  "Merchant Code",
  "Merchant Name",
  "Merchant Type",
  "Residence Name",
  "Contact Name",
  "Contact Email",
  "Contact Phone",
  "Bank Name",
  "Account Holder",
  "Account Number",
  "Branch Code",
  "Bank Reference",
  "Bank Status",
  "Merchant Status",
  "Notes",
] as const;

const KEY_BY_HEADER: Record<string, string> = {
  "merchant code": "merchantCode",
  code: "merchantCode",
  "merchant name": "name",
  name: "name",
  "merchant type": "merchantType",
  type: "merchantType",
  "residence name": "residenceName",
  "accommodation name": "residenceName",
  residence: "residenceName",
  "contact name": "contactName",
  "contact email": "contactEmail",
  "contact phone": "contactPhone",
  "bank name": "bankName",
  "account holder": "accountHolder",
  "account number": "accountNumber",
  "branch code": "branchCode",
  "bank reference": "bankReference",
  "bank status": "bankStatus",
  "merchant status": "status",
  status: "status",
  notes: "notes",
};

export type MerchantRowInput = Record<string, unknown> & { sourceRow?: number };

export function mapMerchantRecord(record: Record<string, unknown>, sourceRow: number): MerchantRowInput {
  const out: MerchantRowInput = { sourceRow };
  for (const [header, value] of Object.entries(record)) {
    const key = KEY_BY_HEADER[header.toLowerCase().replace(/[_-]+/g, " ").trim()];
    if (key) (out as any)[key] = value;
  }
  return out;
}

/**
 * Placeholders used on the Grow-Link sheet where the value is pulled from the
 * merchant registration / residence record instead of being typed in.
 */
const AUTO_PULL = /^(auto\s*-?\s*pull|auto|pull\s+from\b.*|from\s+registration|n\/?a|tbc|-|—)$/i;

export const isAutoPull = (v: unknown) => AUTO_PULL.test(String(v ?? "").trim());

const s = (v: unknown): string | null => {
  const t = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  if (t === "" || AUTO_PULL.test(t)) return null;
  return t;
};

export type MerchantNote = { field: string; message: string };

export type CleanMerchantRow = {
  sourceRow: number;
  merchantCode: string | null;
  name: string;
  merchantType: string;
  residenceName: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  bankName: string | null;
  accountHolder: string | null;
  accountNumberLast4: string | null;
  branchCode: string | null;
  bankReference: string | null;
  bankStatus: string;
  status: string;
  notes: string | null;
};

/** Field-level check of one merchant line. */
export function validateMerchantRow(
  input: MerchantRowInput,
  index: number,
): { row: CleanMerchantRow | null; errors: MerchantNote[]; warnings: MerchantNote[] } {
  const sourceRow = input.sourceRow ?? index + 2;
  const errors: MerchantNote[] = [];
  const warnings: MerchantNote[] = [];

  const name = s(input['name']);
  if (!name) errors.push({ field: "Merchant Name", message: "The merchant name is missing." });

  const merchantCode = s(input['merchantCode']);

  let merchantType = s(input['merchantType'])?.toLowerCase().replace(/[\s-]+/g, "_") ?? "accommodation_provider";
  if (merchantType === "provider" || merchantType === "accommodation") merchantType = "accommodation_provider";
  if (merchantType === "institution") merchantType = "university";
  if (!MERCHANT_TYPES.includes(merchantType as any)) {
    errors.push({
      field: "Merchant Type",
      message: `"${String(input['merchantType'])}" is not a merchant type. Use accommodation provider, university or other.`,
    });
  }

  const contactEmail = s(input['contactEmail']);
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))
    errors.push({ field: "Contact Email", message: `"${contactEmail}" is not a valid email address.` });

  const accountNumber = s(input['accountNumber'])?.replace(/[\s-]/g, "") ?? null;
  if (accountNumber && !/^\d{4,20}$/.test(accountNumber))
    errors.push({ field: "Account Number", message: "The account number should contain digits only." });
  const accountNumberLast4 = accountNumber ? accountNumber.slice(-4) : null;

  const bankName = s(input['bankName']);
  const accountHolder = s(input['accountHolder']);
  const branchCode = s(input['branchCode']);
  if (branchCode && !/^\d{3,8}$/.test(branchCode))
    errors.push({ field: "Branch Code", message: "The branch code should be 3–8 digits." });

  if (!bankName || !accountHolder || !accountNumberLast4)
    warnings.push({
      field: "Banking",
      message: "Banking details are incomplete — accommodation payments to this merchant cannot be released yet.",
    });

  let bankStatus = s(input['bankStatus'])?.toLowerCase() ?? "pending";
  if (!MERCHANT_BANK_STATUSES.includes(bankStatus as any)) {
    errors.push({ field: "Bank Status", message: `"${bankStatus}" is not a bank status. Use pending, verified or failed.` });
    bankStatus = "pending";
  }

  let status = s(input['status'])?.toLowerCase() ?? "active";
  if (!MERCHANT_STATUSES.includes(status as any)) {
    errors.push({ field: "Merchant Status", message: `"${status}" is not a status. Use active, suspended or closed.` });
    status = "active";
  }

  if (errors.length) return { row: null, errors, warnings };

  return {
    row: {
      sourceRow,
      merchantCode,
      name: name!,
      merchantType,
      residenceName: s(input['residenceName']),
      contactName: s(input['contactName']),
      contactEmail,
      contactPhone: s(input['contactPhone']),
      bankName,
      accountHolder,
      accountNumberLast4,
      branchCode,
      bankReference: s(input['bankReference']),
      bankStatus,
      status,
      notes: s(input['notes']),
    },
    errors,
    warnings,
  };
}

export type MerchantPreviewRow = {
  sourceRow: number;
  name: string;
  merchantCode: string | null;
  /** Set when the code was generated or taken from the existing merchant record. */
  merchantCodeSource: string | null;
  merchantType: string;
  residence: string | null;
  contact: string | null;
  contactSource: string | null;
  action: "create" | "update";
  matchedOn: string | null;
  bankSummary: string;
  errors: MerchantNote[];
  warnings: MerchantNote[];
};

export type MerchantPreviewResult = {
  rows: MerchantPreviewRow[];
  ready: number;
  warned: number;
  blocked: number;
  total: number;
};

export type MerchantApplyResult = {
  created: number;
  updated: number;
  skipped: number;
  errors: { row: number; field: string; message: string }[];
};

export function merchantTemplateRows() {
  return [
    {
      "Merchant Code": "Pull from Merchant registration",
      "Merchant Name": "TAR Capital",
      "Merchant Type": "accommodation_provider",
      "Residence Name": "Fulo 885P",
      "Contact Name": "Auto Pull",
      "Contact Email": "Auto Pull",
      "Contact Phone": "Auto Pull",
      "Bank Name": "Standard Bank",
      "Account Holder": "Tar Capital 885P",
      "Account Number": "1234567890",
      "Branch Code": "051001",
      "Bank Reference": "885P Rent",
      "Bank Status": "verified",
      "Merchant Status": "active",
      Notes: "",
    },
    {
      "Merchant Code": "Pull from Merchant registration",
      "Merchant Name": "Tar Capital",
      "Merchant Type": "accommodation_provider",
      "Residence Name": "Fulo 45P",
      "Contact Name": "Auto Pull",
      "Contact Email": "Auto Pull",
      "Contact Phone": "Auto Pull",
      "Bank Name": "ABSA",
      "Account Holder": "Tar Capital 455P",
      "Account Number": "4055512345",
      "Branch Code": "632005",
      "Bank Reference": "45P Rents",
      "Bank Status": "verified",
      "Merchant Status": "active",
      Notes: "",
    },
    {
      "Merchant Code": "Pull from Merchant registration",
      "Merchant Name": "University of Venda",
      "Merchant Type": "university",
      "Residence Name": "",
      "Contact Name": "Auto Pull",
      "Contact Email": "Auto Pull",
      "Contact Phone": "Auto Pull",
      "Bank Name": "ABSA",
      "Account Holder": "University of Venda",
      "Account Number": "4055512346",
      "Branch Code": "632005",
      "Bank Reference": "UNIVEN-TUITION",
      "Bank Status": "verified",
      "Merchant Status": "active",
      Notes: "",
    },
  ];
}
