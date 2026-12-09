/**
 * Grow-Link Pay — monthly funding batch upload validation.
 *
 * Shared by the browser (so a pasted or uploaded file is checked before it is
 * sent) and by the server (which re-checks everything before anything is
 * stored). Every rule here comes from the bulk upload file requirements.
 */

export const PAY_CATEGORIES = [
  "accommodation",
  "living",
  "transport",
  "tuition",
  "books",
  "meals",
  "data",
  "stipend",
  "emergency",
  "other",
] as const;
export type PayBatchCategory = (typeof PAY_CATEGORIES)[number];

export const RECORD_ACTIONS = ["add", "amend", "suspend", "reinstate", "terminate"] as const;
export type RecordAction = (typeof RECORD_ACTIONS)[number];

export const BANK_STATUSES = ["verified", "pending", "failed", "not_applicable"] as const;
export const APPROVAL_STATUSES = ["not_applicable", "pending", "approved", "rejected"] as const;

export const CATEGORY_LABELS: Record<PayBatchCategory, string> = {
  accommodation: "Accommodation",
  living: "Living allowance",
  transport: "Transport allowance",
  tuition: "Tuition fees",
  books: "Book allowance",
  meals: "Meal allowance",
  data: "Data and connectivity",
  stipend: "Stipend",
  emergency: "Emergency support",
  other: "Other approved expense",
};

/** Categories paid to an approved third party rather than the student. */
export const BENEFICIARY_CATEGORIES: PayBatchCategory[] = ["accommodation", "tuition"];
/** Categories paid into the student's own verified bank account. */
export const STUDENT_PAID_CATEGORIES: PayBatchCategory[] = [
  "living",
  "transport",
  "meals",
  "books",
  "data",
  "stipend",
  "emergency",
];

export type BatchRowInput = {
  sourceRow?: number;
  recordAction?: string;
  studentNumber?: string;
  idNumber?: string;
  fullName?: string;
  mobileNumber?: string;
  email?: string;
  funderCode?: string;
  universityCode?: string;
  programmeCode?: string;
  category?: string;
  amount?: string | number;
  approvedAmount?: string | number | null;
  startDate?: string;
  endDate?: string;
  recurring?: string | boolean;
  beneficiaryCode?: string;
  beneficiaryName?: string;
  studentBankStatus?: string;
  invoiceReference?: string;
  academicTerm?: string;
  funderApprovalRequired?: string | boolean;
  funderApprovalStatus?: string;
  sponsorReference?: string;
  amendmentReason?: string;
  effectiveDate?: string;
  supportingDocumentReference?: string;
  paymentPurpose?: string;
};

export type RowError = { row: number; field: string; reason: string; correction: string };

export type CleanRow = {
  sourceRow: number;
  recordAction: RecordAction;
  studentNumber: string | null;
  idNumber: string | null;
  fullName: string;
  mobileNumber: string | null;
  email: string | null;
  funderCode: string | null;
  universityCode: string | null;
  programmeCode: string | null;
  category: PayBatchCategory;
  amount: number;
  approvedAmount: number | null;
  startDate: string | null;
  endDate: string | null;
  recurring: boolean;
  beneficiaryCode: string | null;
  beneficiaryName: string | null;
  studentBankStatus: string;
  invoiceReference: string | null;
  academicTerm: string | null;
  funderApprovalRequired: boolean;
  funderApprovalStatus: string;
  sponsorReference: string;
  amendmentReason: string | null;
  effectiveDate: string | null;
  supportingDocumentReference: string | null;
  paymentPurpose: string | null;
};

const s = (v: unknown): string | null => {
  const t = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return t === "" ? null : t;
};
const yes = (v: unknown, fallback = false): boolean => {
  if (typeof v === "boolean") return v;
  const t = s(v)?.toLowerCase();
  if (!t) return fallback;
  return ["y", "yes", "true", "1"].includes(t);
};
const isDate = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function validateRow(
  input: BatchRowInput,
  index: number,
): { row: CleanRow | null; errors: RowError[] } {
  const rowNo = input.sourceRow ?? index + 1;
  const errors: RowError[] = [];
  const fail = (field: string, reason: string, correction: string) =>
    errors.push({ row: rowNo, field, reason, correction });

  const recordAction = (s(input.recordAction)?.toLowerCase() ?? "add") as RecordAction;
  if (!RECORD_ACTIONS.includes(recordAction))
    fail(
      "Record Action",
      `"${input.recordAction}" is not a recognised action.`,
      `Use one of: ${RECORD_ACTIONS.join(", ")}.`,
    );

  const fullName = s(input.fullName);
  if (!fullName)
    fail("Full Name", "The student's full name is missing.", "Add the student's full name.");

  const studentNumber = s(input.studentNumber);
  const idNumber = s(input.idNumber);
  if (!studentNumber && !idNumber)
    fail(
      "Student Number / ID",
      "No student number or ID/passport number.",
      "Add a student number or an ID/passport number.",
    );

  const mobileNumber = s(input.mobileNumber);
  const email = s(input.email);
  if (!mobileNumber && !email)
    fail(
      "Mobile / Email",
      "No way to contact the student.",
      "Add a mobile number or an email address.",
    );
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    fail("Email Address", `"${email}" is not a valid email address.`, "Correct the email address.");

  const category = s(input.category)?.toLowerCase() as PayBatchCategory | undefined;
  if (!category || !PAY_CATEGORIES.includes(category))
    fail(
      "Expense Category",
      `"${input.category ?? ""}" is not a funding category.`,
      `Use one of: ${PAY_CATEGORIES.join(", ")}.`,
    );

  const amountRaw = s(input.amount)?.replace(/[R,\s]/g, "");
  const amount = Number(amountRaw);
  if (!amountRaw || !Number.isFinite(amount) || amount <= 0)
    fail(
      "Monthly or Approved Amount",
      "The amount is missing or not a positive number.",
      "Enter the monthly amount, for example 4500.00.",
    );

  const approvedRaw = s(input.approvedAmount)?.replace(/[R,\s]/g, "");
  const approvedAmount = approvedRaw ? Number(approvedRaw) : null;
  if (approvedRaw && (!Number.isFinite(approvedAmount!) || approvedAmount! < 0))
    fail(
      "Approved Amount",
      "The approved amount is not a valid number.",
      "Enter a number or leave it blank.",
    );

  const startDate = s(input.startDate);
  if (!startDate)
    fail("Start Date", "The start date is missing.", "Enter the start date as YYYY-MM-DD.");
  else if (!isDate(startDate))
    fail("Start Date", `"${startDate}" is not a valid date.`, "Use the format YYYY-MM-DD.");
  const endDate = s(input.endDate);
  if (endDate && !isDate(endDate))
    fail(
      "End Date",
      `"${endDate}" is not a valid date.`,
      "Use the format YYYY-MM-DD or leave it blank.",
    );
  if (isDate(startDate) && isDate(endDate) && endDate! < startDate!)
    fail("End Date", "The end date is before the start date.", "Correct the dates.");

  const sponsorReference = s(input.sponsorReference);
  if (!sponsorReference)
    fail(
      "Sponsor / Funder Reference",
      "The sponsor reference is missing.",
      "Add the funder's reference for this allocation.",
    );

  const beneficiaryCode = s(input.beneficiaryCode);
  const beneficiaryName = s(input.beneficiaryName);
  if (category && BENEFICIARY_CATEGORIES.includes(category) && !beneficiaryName)
    fail(
      "Institution or Merchant Name",
      `${CATEGORY_LABELS[category]} must be paid to an approved beneficiary.`,
      "Add the institution or accommodation provider name and code.",
    );

  let studentBankStatus = s(input.studentBankStatus)?.toLowerCase() ?? "pending";
  if (!BANK_STATUSES.some((status) => status === studentBankStatus)) {
    fail(
      "Student Bank Status",
      `"${input.studentBankStatus}" is not a bank status.`,
      "Use verified, pending or failed.",
    );
    studentBankStatus = "pending";
  }

  const invoiceReference = s(input.invoiceReference);
  if (category === "tuition" && !invoiceReference)
    fail(
      "Invoice / Fee Statement Reference",
      "Tuition needs a fee statement reference.",
      "Add the invoice or fee statement reference.",
    );

  const academicTerm = s(input.academicTerm);
  if (!academicTerm)
    fail(
      "Academic Term",
      "The academic period is missing.",
      "Add the academic year, semester or month.",
    );

  const funderApprovalRequired = yes(input.funderApprovalRequired, category === "tuition");
  let funderApprovalStatus =
    s(input.funderApprovalStatus)?.toLowerCase() ??
    (funderApprovalRequired ? "pending" : "not_applicable");
  if (!APPROVAL_STATUSES.some((status) => status === funderApprovalStatus)) {
    fail(
      "Funder Approval Status",
      `"${input.funderApprovalStatus}" is not an approval status.`,
      "Use pending, approved or rejected.",
    );
    funderApprovalStatus = "pending";
  }
  if (funderApprovalRequired && funderApprovalStatus === "approved" && approvedAmount == null)
    fail(
      "Approved Amount",
      "Funder approval applies but no approved amount was given.",
      "Enter the amount the funder approved.",
    );

  const amendmentReason = s(input.amendmentReason);
  const effectiveDate = s(input.effectiveDate);
  if (["amend", "suspend", "terminate"].includes(recordAction)) {
    if (!amendmentReason)
      fail(
        "Amendment Reason",
        `A ${recordAction} record needs a written reason.`,
        "Add the reason for the change.",
      );
    if (!effectiveDate)
      fail(
        "Effective Date",
        `A ${recordAction} record needs an effective date.`,
        "Enter the effective date as YYYY-MM-DD.",
      );
    else if (!isDate(effectiveDate))
      fail(
        "Effective Date",
        `"${effectiveDate}" is not a valid date.`,
        "Use the format YYYY-MM-DD.",
      );
  }

  const paymentPurpose = s(input.paymentPurpose);
  if (!paymentPurpose)
    fail(
      "Payment Purpose",
      "The payment narrative is missing.",
      "Add a short description that will appear on the payment.",
    );

  if (errors.length) return { row: null, errors };

  return {
    row: {
      sourceRow: rowNo,
      recordAction,
      studentNumber,
      idNumber,
      fullName: fullName!,
      mobileNumber,
      email,
      funderCode: s(input.funderCode),
      universityCode: s(input.universityCode),
      programmeCode: s(input.programmeCode),
      category: category!,
      amount,
      approvedAmount,
      startDate,
      endDate,
      recurring: yes(input.recurring, true),
      beneficiaryCode,
      beneficiaryName,
      studentBankStatus,
      invoiceReference,
      academicTerm,
      funderApprovalRequired,
      funderApprovalStatus,
      sponsorReference: sponsorReference!,
      amendmentReason,
      effectiveDate,
      supportingDocumentReference: s(input.supportingDocumentReference),
      paymentPurpose,
    },
    errors: [],
  };
}

/** Validate a whole file, also catching duplicates inside the file itself. */
export function validateRows(rows: BatchRowInput[]): { clean: CleanRow[]; errors: RowError[] } {
  const clean: CleanRow[] = [];
  const errors: RowError[] = [];
  const seen = new Map<string, number>();

  rows.forEach((raw, i) => {
    const { row, errors: rowErrors } = validateRow(raw, i);
    if (!row) {
      errors.push(...rowErrors);
      return;
    }
    const key = [
      (row.funderCode ?? "-").toLowerCase(),
      (row.studentNumber ?? row.idNumber ?? row.fullName).toLowerCase(),
      row.category,
      row.sponsorReference.toLowerCase(),
    ].join("|");
    const first = seen.get(key);
    if (first != null) {
      errors.push({
        row: row.sourceRow,
        field: "Duplicate",
        reason: `The same funder, student, category and sponsor reference already appears on row ${first}.`,
        correction: "Remove the duplicate line or change the sponsor reference.",
      });
      return;
    }
    seen.set(key, row.sourceRow);
    clean.push(row);
  });

  return { clean, errors };
}

export const UPLOAD_HEADERS = [
  "Record Action",
  "Student Number",
  "ID or Passport",
  "Full Name",
  "Mobile Number",
  "Email Address",
  "Funder Code",
  "University Code",
  "Programme Code",
  "Expense Category",
  "Amount",
  "Approved Amount",
  "Start Date",
  "End Date",
  "Recurring",
  "Institution or Merchant Code",
  "Institution or Merchant Name",
  "Student Bank Status",
  "Invoice Reference",
  "Academic Term",
  "Funder Approval Required",
  "Funder Approval Status",
  "Sponsor Reference",
  "Amendment Reason",
  "Effective Date",
  "Supporting Document Reference",
  "Payment Purpose",
] as const;

const HEADER_TO_KEY: Record<string, keyof BatchRowInput> = {
  "record action": "recordAction",
  "student number": "studentNumber",
  "id or passport": "idNumber",
  "id number": "idNumber",
  "full name": "fullName",
  "mobile number": "mobileNumber",
  "email address": "email",
  email: "email",
  "funder code": "funderCode",
  "university code": "universityCode",
  "programme code": "programmeCode",
  "expense category": "category",
  category: "category",
  amount: "amount",
  "monthly amount": "amount",
  "approved amount": "approvedAmount",
  "start date": "startDate",
  "end date": "endDate",
  recurring: "recurring",
  "institution or merchant code": "beneficiaryCode",
  "merchant code": "beneficiaryCode",
  "institution or merchant name": "beneficiaryName",
  "merchant name": "beneficiaryName",
  "student bank status": "studentBankStatus",
  "invoice reference": "invoiceReference",
  "academic term": "academicTerm",
  "funder approval required": "funderApprovalRequired",
  "funder approval status": "funderApprovalStatus",
  "sponsor reference": "sponsorReference",
  "amendment reason": "amendmentReason",
  "effective date": "effectiveDate",
  "supporting document reference": "supportingDocumentReference",
  "payment purpose": "paymentPurpose",
};

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

/** Turn a pasted or uploaded CSV into rows, keeping the real file row numbers. */
export function parseUploadCsv(text: string): BatchRowInput[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const headers = splitCsvLine(lines[0]!).map((h) => h.toLowerCase().replace(/[_-]+/g, " ").trim());
  return lines.slice(1).map((line, i) => {
    const cells = splitCsvLine(line);
    const row: BatchRowInput = { sourceRow: i + 2 };
    headers.forEach((h, c) => {
      const key = HEADER_TO_KEY[h];
      if (key) Object.assign(row, { [key]: cells[c] ?? "" });
    });
    return row;
  });
}

export function templateCsv(): string {
  return `${UPLOAD_HEADERS.join(",")}\nAdd,20240001,0101015800081,Thabo Mokoena,0821234567,thabo@example.ac.za,FND-001,UNI-001,PRG-2026,accommodation,4500.00,,2026-02-01,2026-11-30,Yes,ACC-014,Sunrise Student Village,not_applicable,,2026 Semester 1,No,not_applicable,SPN-2026-0001,,,DOC-1001,February accommodation\n`;
}

export function errorReportCsv(errors: RowError[]): string {
  const head = "Row,Field,Reason,Required correction";
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return [
    head,
    ...errors.map((e) => [e.row, esc(e.field), esc(e.reason), esc(e.correction)].join(",")),
  ].join("\n");
}
