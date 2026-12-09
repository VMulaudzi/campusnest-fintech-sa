/**
 * Grow-Link Pay — funded student bulk upload (client + server shared).
 *
 * One spreadsheet row = one student, one funding category, for the target
 * month. On top of the funding line itself the file carries everything Pay
 * needs to build the student profile: contact details, banking details and
 * the accommodation merchant the residence portion is paid to.
 */
import {
  validateRow,
  type BatchRowInput,
  type CleanRow,
  type RowError,
  CATEGORY_LABELS,
  PAY_CATEGORIES,
  type PayBatchCategory,
} from "@/lib/pay-batch-validation";

export { CATEGORY_LABELS, PAY_CATEGORIES };
export type { PayBatchCategory, RowError };

export type FundedRowInput = Record<string, string | number | boolean | null | undefined> & {
  sourceRow?: number;
};

/** Funding-category tick columns: one column per category, Yes/No. */
export const CATEGORY_COLUMNS: { header: string; category: PayBatchCategory; key: string }[] = [
  { header: "Fund: Accommodation", category: "accommodation", key: "fundAccommodation" },
  { header: "Fund: Tuition", category: "tuition", key: "fundTuition" },
  { header: "Fund: Transport", category: "transport", key: "fundTransport" },
  { header: "Fund: Living Allowance", category: "living", key: "fundLiving" },
  { header: "Fund: Books", category: "books", key: "fundBooks" },
  { header: "Fund: Meals", category: "meals", key: "fundMeals" },
  { header: "Fund: Data", category: "data", key: "fundData" },
  { header: "Fund: Stipend", category: "stipend", key: "fundStipend" },
  { header: "Fund: Other", category: "other", key: "fundOther" },
];

/** Column headings of the funded-student template, in order. One row = one student. */
export const FUNDED_HEADERS = [
  "Record Action",
  "Student Number",
  "ID or Passport",
  "Full Name",
  "Mobile Number",
  "Email Address",
  "Funder Name",
  "University Name",
  "Programme Code",
  "Qualification",
  "Year of Study",
  "Residence Status",
  ...CATEGORY_COLUMNS.map((c) => c.header),
  "Payment Month",
  "Start Date",

  "End Date",
  "Recurring",
  "Academic Year",
  "Academic Term",
  "Sponsor Reference",
  "Invoice Reference",
  "Funder Approval Required",
  "Funder Approval Status",
  "Supporting Document Reference",
  "Amendment Reason",
  "Effective Date",
  "Bank Name",
  "Account Holder",
  "Account Number",
  "Account Type",
  "Branch Code",
  "Bank Verification Status",
] as const;

const CATEGORY_HEADER_KEYS: Record<string, string> = {};
for (const c of CATEGORY_COLUMNS) {
  const label = c.header.replace(/^fund:\s*/i, "").toLowerCase();
  for (const prefix of ["fund", "funding category", "category", "funded"]) {
    CATEGORY_HEADER_KEYS[`${prefix}: ${label}`] = c.key;
    CATEGORY_HEADER_KEYS[`${prefix} ${label}`] = c.key;
  }
}
// Wording used on the sample sheets.
CATEGORY_HEADER_KEYS["funding category: living expenses"] = "fundLiving";
CATEGORY_HEADER_KEYS["fund: living expenses"] = "fundLiving";
CATEGORY_HEADER_KEYS["funding category: book allowance"] = "fundBooks";
CATEGORY_HEADER_KEYS["funding category: living allowance"] = "fundLiving";

const KEY_BY_HEADER: Record<string, string> = {
  "record action": "recordAction",
  "student number": "studentNumber",
  "id or passport": "idNumber",
  "id number": "idNumber",
  "full name": "fullName",
  "mobile number": "mobileNumber",
  phone: "mobileNumber",
  "email address": "email",
  email: "email",
  "funder name": "funderName",
  "funder code": "funderName",
  funder: "funderName",
  "university name": "universityName",
  "university code": "universityName",
  institution: "universityName",
  university: "universityName",
  "programme code": "programmeCode",
  programme: "programmeCode",
  qualification: "qualification",
  course: "qualification",
  "year of study": "yearOfStudy",
  "residence status": "residenceStatus",
  "funding category": "category",
  "expense category": "category",
  category: "category",
  amount: "amount",
  "monthly amount": "amount",
  "approved amount": "approvedAmount",
  "payment month": "periodMonth",
  month: "periodMonth",
  "target month": "periodMonth",
  "period month": "periodMonth",
  "start date": "startDate",

  "end date": "endDate",
  recurring: "recurring",
  "academic year": "academicYear",
  "academic term": "academicTerm",
  "sponsor reference": "sponsorReference",
  "payment purpose": "paymentPurpose",
  "invoice reference": "invoiceReference",
  "funder approval required": "funderApprovalRequired",
  "funder approval status": "funderApprovalStatus",
  "supporting document reference": "supportingDocumentReference",
  "amendment reason": "amendmentReason",
  "effective date": "effectiveDate",
  "bank name": "bankName",
  "account holder": "accountHolder",
  "account number": "accountNumber",
  "account type": "accountType",
  "branch code": "branchCode",
  "bank verification status": "bankStatus",
  "student bank status": "bankStatus",
  "residence name": "residenceName",
  "accommodation name": "residenceName",
  "merchant code": "merchantCode",
  "institution or merchant code": "merchantCode",
  "room number": "roomNumber",
  "bed label": "bedLabel",
  "monthly rent": "monthlyRent",
  "lease start": "leaseStart",
  "lease end": "leaseEnd",
  ...CATEGORY_HEADER_KEYS,
};

/**
 * Guidance text people leave in the template ("Auto pull from the list
 * Merchants", "As Allocated in Student Living…", "Auto generate") is an
 * instruction, not a value. Treat those cells as blank so the system pulls the
 * real record instead of trying to match the sentence.
 */
const PLACEHOLDER =
  /(auto[\s-]*pull|auto[\s-]*generate|as allocated|as per (the )?funder allowance|it must pull|the system (just )?(needs|will|must)|pull (from|data)|leave blank|to be confirmed)/i;

export const isPlaceholderCell = (v: unknown) =>
  typeof v === "string" && v.trim().length > 12 && PLACEHOLDER.test(v);

/** Map one spreadsheet record (any accepted heading spelling) onto our keys. */
export function mapRecord(record: Record<string, unknown>, sourceRow: number): FundedRowInput {
  const out: FundedRowInput = { sourceRow };
  for (const [header, value] of Object.entries(record)) {
    const key = KEY_BY_HEADER[header.toLowerCase().replace(/[_-]+/g, " ").trim()];
    if (key) {
      const cell = isPlaceholderCell(value) ? null : value;
      const normalized =
        cell == null ||
        typeof cell === "string" ||
        typeof cell === "number" ||
        typeof cell === "boolean"
          ? cell
          : String(cell);
      Object.assign(out, { [key]: normalized });
    }
  }
  return out;
}

export const text = (v: unknown): string | null => {
  const t = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return t === "" ? null : t;
};
export const num = (v: unknown): number | null => {
  const t = text(v)?.replace(/[R,\s]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
export const truthy = (v: unknown, fallback = false) => {
  if (typeof v === "boolean") return v;
  const t = text(v)?.toLowerCase();
  if (!t) return fallback;
  return ["y", "yes", "true", "1"].includes(t);
};

/** Turn a funded-student row into the funding line the batch importer takes. */
export function toBatchRow(row: FundedRowInput): BatchRowInput {
  return {
    sourceRow: row.sourceRow,
    recordAction: text(row.recordAction) ?? "add",
    studentNumber: text(row.studentNumber) ?? undefined,
    idNumber: text(row.idNumber) ?? undefined,
    fullName: text(row.fullName) ?? undefined,
    mobileNumber: text(row.mobileNumber) ?? undefined,
    email: text(row.email) ?? undefined,
    funderCode: text(row.funderName) ?? undefined,
    universityCode: text(row.universityName) ?? undefined,
    programmeCode: text(row.programmeCode) ?? undefined,
    category: text(row.category)?.toLowerCase() ?? undefined,
    amount: text(row.amount) ?? undefined,
    approvedAmount: text(row.approvedAmount) ?? undefined,
    startDate: text(row.startDate) ?? undefined,
    endDate: text(row.endDate) ?? undefined,
    recurring: text(row.recurring) ?? undefined,
    beneficiaryCode: text(row.merchantCode) ?? undefined,
    beneficiaryName: text(row.residenceName) ?? undefined,
    studentBankStatus: text(row.bankStatus)?.toLowerCase() ?? undefined,
    invoiceReference: text(row.invoiceReference) ?? undefined,
    academicTerm: text(row.academicTerm) ?? text(row.academicYear) ?? undefined,
    funderApprovalRequired: text(row.funderApprovalRequired) ?? undefined,
    funderApprovalStatus: text(row.funderApprovalStatus) ?? undefined,
    sponsorReference: text(row.sponsorReference) ?? undefined,
    amendmentReason: text(row.amendmentReason) ?? undefined,
    effectiveDate: text(row.effectiveDate) ?? undefined,
    supportingDocumentReference: text(row.supportingDocumentReference) ?? undefined,
    paymentPurpose: text(row.paymentPurpose) ?? undefined,
  };
}

export type RowNote = { field: string; message: string };

/** How many months this row funds — drives the yearly figure the student sees. */
export function fundingMonths(row: FundedRowInput): number {
  const start = text(row["startDate"]);
  const end = text(row["endDate"]);
  if (start && end) {
    const a = new Date(`${start.length === 7 ? `${start}-01` : start}T00:00:00Z`);
    const b = new Date(`${end.length === 7 ? `${end}-01` : end}T00:00:00Z`);
    if (!Number.isNaN(a.getTime()) && !Number.isNaN(b.getTime())) {
      const months =
        (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + 1;
      if (months >= 1 && months <= 12) return months;
    }
  }
  return 10;
}

export type PreviewRow = {
  sourceRow: number;
  name: string;
  studentNumber: string | null;
  category: string;
  amount: number;
  /** Months funded and the year total written to the student's funding profile. */
  months: number;
  annualApproved: number;
  /** create | update — what happens to the student record. */
  studentAction: "create" | "update";
  bankAction: "none" | "create" | "update";
  profileAction: "create" | "update";
  residence: string | null;
  merchant: string | null;
  /** Plain-language note on where the amount and residence details came from. */
  source: string;
  errors: RowNote[];
  warnings: RowNote[];
};

/** One line of the residence → merchant mapping audit shown with the preview. */
export type MerchantAuditRow = {
  residenceName: string;
  rows: number[];
  accommodationName: string | null;
  accreditationStatus: string | null;
  merchantCodeInFile: string | null;
  merchantCode: string | null;
  merchantName: string | null;
  merchantStatus: string | null;
  bankName: string | null;
  accountHolder: string | null;
  accountLast4: string | null;
  bankStatus: string | null;
  /** matched | no_residence | no_merchant */
  outcome: "matched" | "no_residence" | "no_merchant";
  bankVerified: boolean;
};

export type PreviewResult = {
  periodMonth: string;
  universityName: string;
  rows: PreviewRow[];
  merchantAudit: MerchantAuditRow[];
  ready: number;
  warned: number;
  blocked: number;
  total: number;
};

export type ApplyResult = {
  batchId: string;
  batchCreated: boolean;
  studentsCreated: number;
  studentsUpdated: number;
  bankAccounts: number;
  profiles: number;
  /** Category allocations written onto the student funding profiles. */
  allocations: number;
  linesAccepted: number;
  linesRejected: number;
  errors: RowError[];
};

/** Basic shape check used by the browser before anything is sent. */
export function quickCheck(rows: FundedRowInput[]): RowError[] {
  const errors: RowError[] = [];
  rows.forEach((r, i) => {
    const { errors: e } = validateRow(toBatchRow(r), i);
    errors.push(...e);
  });
  return errors;
}

/** Which funding categories a student row has ticked. */
export function tickedCategories(row: FundedRowInput): PayBatchCategory[] {
  const out: PayBatchCategory[] = [];
  for (const c of CATEGORY_COLUMNS) {
    if (truthy(row[c.key], false)) out.push(c.category);
  }
  if (!out.length) {
    const legacy = text(row["category"])?.toLowerCase() as PayBatchCategory | undefined;
    if (legacy && (PAY_CATEGORIES as readonly string[]).includes(legacy)) out.push(legacy);
  }
  return out;
}

/**
 * True when the file actually states Yes/No for at least one category on this
 * row. When it does not, the funder's allowance rules decide the categories.
 */
export function hasCategoryChoices(row: FundedRowInput): boolean {
  for (const c of CATEGORY_COLUMNS) {
    if (text(row[c.key])) return true;
  }
  return !!text(row["category"]);
}

export function fundedTemplateRows(): Partial<
  Record<(typeof FUNDED_HEADERS)[number], string | number>
>[] {
  /** One student = one row. Tick Yes on each category the funder pays. */
  const base = {
    "Record Action": "add",
    "Funder Name": "NSFAS",
    "University Name": "University of Venda",
    "Programme Code": "PRG-2026",
    "Start Date": "2026-02-01",
    "End Date": "2026-11-30",
    Recurring: "Yes",
    "Academic Year": 2026,
    "Academic Term": "2026 Semester 1",
    "Invoice Reference": "",
    "Funder Approval Required": "No",
    "Funder Approval Status": "not_applicable",
    "Supporting Document Reference": "",
    "Amendment Reason": "",
    "Effective Date": "",
    "Account Type": "savings",
    "Bank Verification Status": "pending",
  };

  const ticks = (on: string[]) =>
    Object.fromEntries(
      CATEGORY_COLUMNS.map((c) => [c.header, on.includes(c.category) ? "Yes" : "No"]),
    );

  return [
    {
      ...base,
      "Student Number": "20240001",
      "ID or Passport": "0101015800081",
      "Full Name": "Thabo Mokoena",
      "Mobile Number": "0821234567",
      "Email Address": "thabo@example.ac.za",
      Qualification: "BSc Computer Science",
      "Year of Study": 2,
      "Residence Status": "resident",
      "Sponsor Reference": "SPN-2026-0001",
      "Bank Name": "Standard Bank",
      "Account Holder": "T Mokoena",
      "Account Number": "1234567890",
      "Branch Code": "051001",
      ...ticks(["accommodation", "living", "books", "meals"]),
    },
    {
      ...base,
      "Student Number": "20240002",
      "ID or Passport": "0203045800082",
      "Full Name": "Naledi Dlamini",
      "Mobile Number": "0839876543",
      "Email Address": "naledi@example.ac.za",
      Qualification: "BCom Accounting",
      "Year of Study": 1,
      "Residence Status": "non_resident",
      "Sponsor Reference": "SPN-2026-0002",
      "Bank Name": "Capitec",
      "Account Holder": "N Dlamini",
      "Account Number": "9988776655",
      "Branch Code": "470010",
      ...ticks(["transport", "tuition", "living", "books"]),
    },
  ];
}

export type { CleanRow };
