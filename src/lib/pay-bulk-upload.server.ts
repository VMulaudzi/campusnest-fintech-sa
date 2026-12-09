/**
 * Grow-Link Pay — funded student bulk upload (server).
 *
 * Preview checks every line against the real student, residence and merchant
 * records before anything is written. Apply creates/updates the student, the
 * student's bank record and the funding profile, then writes the funding lines
 * into the monthly batch so the existing validate → approve → load → release
 * flow continues unchanged.
 */
import { validateRow, type BatchRowInput, type RowError } from "@/lib/pay-batch-validation";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Database, TablesInsert } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  toBatchRow,
  text,
  num,
  truthy,
  tickedCategories,
  hasCategoryChoices,
  fundingMonths,
  CATEGORY_COLUMNS,
  CATEGORY_LABELS,
  type ApplyResult,
  type PayBatchCategory,
  type FundedRowInput,
  type MerchantAuditRow,
  type PreviewResult,
  type PreviewRow,
  type RowNote,
} from "@/lib/pay-bulk-upload";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const PAY_ROLES = [
  "super_admin",
  "grow_link_admin",
  "manager",
  "finance_officer",
  "campus_admin",
  "university_staff",
] as const;

export async function assertPayUploadAccess(ctx: Ctx) {
  for (const role of PAY_ROLES) {
    const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: role });
    if (data === true) return role;
  }
  throw new Error("You do not have permission to bulk upload funding data.");
}

const monthStart = (value: string) => {
  const d = new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error("That month is not a valid date.");
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
};

const norm = (v: string | null | undefined) => (v ?? "").toLowerCase().trim();

async function loadLookups(
  universityId: string,
  academicYear: number,
  period: string,
  selectedFunderId: string | null,
) {
  const db = await admin();
  const [
    students,
    accommodations,
    merchants,
    bankAccounts,
    profiles,
    allocations,
    funders,
    rules,
    categories,
    university,
  ] = await Promise.all([
    db.from("students").select("id, student_number, id_number, email, first_name, last_name"),
    db.from("accommodations").select("id, name, accreditation_status"),
    db
      .from("pay_merchants")
      .select(
        "id, merchant_code, name, accommodation_id, bank_name, account_holder, account_number_last4, bank_status, status",
      ),
    db.from("pay_student_bank_accounts").select("id, student_id"),
    db.from("pay_student_funding_profiles").select("id, student_id, funder_id, academic_year"),
    db
      .from("allocations")
      .select(
        "student_id, status, monthly_rate, bed_label, rooms(room_number, accommodation_id, accommodations(name))",
      ),
    db.from("funders").select("id, name"),
    db.from("funder_allowance_rules").select("*").eq("academic_year", academicYear),
    db
      .from("pay_funding_categories")
      .select("id, code, name, funder_id, is_active, start_date, end_date, max_allocation"),
    db.from("universities").select("id, name").eq("id", universityId).maybeSingle(),
  ]);

  return {
    students: students.data ?? [],
    accommodations: accommodations.data ?? [],
    merchants: merchants.data ?? [],
    bankAccounts: bankAccounts.data ?? [],
    profiles: profiles.data ?? [],
    allocations: allocations.data ?? [],
    funders: funders.data ?? [],
    rules: rules.data ?? [],
    categories: categories.data ?? [],
    academicYear,
    period,
    selectedFunderId,
    university: university.data ?? null,
  };
}

type Lookups = Awaited<ReturnType<typeof loadLookups>>;

/** Allowance-rule category names differ slightly from batch category names. */
const RULE_CATEGORY: Record<string, string> = { living: "living_allowance" };

function pickRule(
  l: Lookups,
  category: string,
  funderId: string | null,
  universityId: string,
  resident: boolean,
) {
  const wanted = RULE_CATEGORY[category] ?? category;
  const group = resident ? "resident" : "non_resident";
  const matches = l.rules.filter(
    (r) =>
      (!funderId || r.funder_id === funderId) &&
      (r.category === wanted || r.category === category) &&
      (r.applies_to === "all" || r.applies_to === group),
  );
  return (
    matches.find((r) => r.university_id === universityId) ??
    matches.find((r) => !r.university_id) ??
    null
  );
}

/**
 * When the file leaves the Yes/No columns blank, the funder's own allowance
 * rules decide which categories this student is funded for.
 */
function derivedCategories(
  l: Lookups,
  funderId: string | null,
  universityId: string,
  resident: boolean,
): PayBatchCategory[] {
  if (!funderId) return [];
  const group = resident ? "resident" : "non_resident";
  const out: PayBatchCategory[] = [];
  for (const c of CATEGORY_COLUMNS) {
    const rule = pickRule(l, c.category, funderId, universityId, resident);
    if (rule && (rule.applies_to === "all" || rule.applies_to === group)) {
      out.push(c.category);
    }
  }
  return out;
}

/** The configured funding category (if the funder set one up) for this code. */
function pickCategoryConfig(l: Lookups, category: string, funderId: string | null) {
  const wanted = [category, RULE_CATEGORY[category] ?? category].map((c) => norm(c));
  const matches = l.categories.filter((c) => wanted.includes(norm(c.code)));
  return (
    matches.find((c) => funderId && c.funder_id === funderId) ??
    matches.find((c) => !c.funder_id) ??
    null
  );
}

function activeAllocation(l: Lookups, studentId: string | null | undefined) {
  if (!studentId) return null;
  const mine = l.allocations.filter((a) => a.student_id === studentId);
  return mine.find((a) => norm(a.status) === "active") ?? mine[0] ?? null;
}

/**
 * Expand one student row into one funding line per ticked category, filling the
 * amount from the funder's allowance rule and the accommodation details from
 * the student's live room allocation. Nothing is typed in by hand.
 */
function expandStudentRow(
  l: Lookups,
  row: FundedRowInput,
  universityId: string,
): { row: FundedRowInput; source: string; notes: RowNote[]; warnNotes: RowNote[] }[] {
  const explicitCategories = tickedCategories(row);
  const rowStatesCategories = hasCategoryChoices(row);

  const student = matchStudent(l, row);
  const alloc = activeAllocation(l, student?.id);
  const accommodationId = alloc?.rooms?.accommodation_id ?? null;
  const accommodation = accommodationId
    ? (l.accommodations.find((a) => a.id === accommodationId) ?? null)
    : matchAccommodation(l, text(row["residenceName"]));
  const merchant = matchMerchant(l, text(row["merchantCode"]), accommodation?.id ?? null);
  const statedResident = norm(text(row["residenceStatus"])).startsWith("resident");
  const resident = !!alloc || statedResident;

  const funderName = text(row["funderName"]);
  const namedFunder = funderName
    ? (l.funders.find((f) => norm(f.name) === norm(funderName)) ?? null)
    : null;
  const selectedFunder = l.selectedFunderId
    ? (l.funders.find((f) => f.id === l.selectedFunderId) ?? null)
    : null;
  const funder = namedFunder ?? selectedFunder;
  const funderProblem: RowNote | null =
    funderName && !namedFunder
      ? {
          field: "Funder Name",
          message: `"${funderName}" does not match any funder on Grow-Link, so the funding allowance rules cannot be applied.`,
        }
      : !funder
        ? {
            field: "Funder Name",
            message:
              "No funder is named on this row and none is selected above, so no allowance rules can be matched.",
          }
        : null;

  const autoCategories =
    explicitCategories.length || rowStatesCategories
      ? []
      : derivedCategories(l, funder?.id ?? null, universityId, resident);
  const categories = explicitCategories.length ? explicitCategories : autoCategories;
  const autoNote: RowNote | null = autoCategories.length
    ? {
        field: "Funding categories",
        message: `Set automatically from ${funder?.name ?? "the funder"}'s allowance rules: ${autoCategories
          .map((c) => CATEGORY_LABELS[c] ?? c)
          .join(", ")}.`,
      }
    : null;

  if (!categories.length) {
    return [
      {
        row: { ...row, category: undefined, amount: undefined },
        source: "No funding category ticked",
        notes: [
          {
            field: "Funding categories",
            message: rowStatesCategories
              ? 'No category is marked "Yes" on this row, so there is nothing to fund.'
              : `No category is marked on this row and ${funder?.name ?? "the funder"} has no allowance rules for ${l.academicYear} (${resident ? "resident" : "non-resident"}) to set them automatically.`,
          },
        ],
        warnNotes: [],
      },
    ];
  }

  return categories.map((category) => {
    const notes: RowNote[] = [];
    const warnNotes: RowNote[] = autoNote ? [autoNote] : [];

    let amount: number | null = null;
    let source = "";

    const label = CATEGORY_LABELS[category] ?? category;
    const rule = pickRule(l, category, funder?.id ?? null, universityId, resident);
    const cap = rule ? num(rule.monthly_amount) : null;
    const config = pickCategoryConfig(l, category, funder?.id ?? null);
    const monthLabel = l.period.slice(0, 7);

    if (funderProblem) notes.push(funderProblem);

    // The category must be live for the month being loaded.
    if (config) {
      if (config.is_active === false)
        notes.push({
          field: label,
          message: `${config.name ?? label} is switched off in the funding categories.`,
        });
      if (config.start_date && config.start_date > l.period)
        notes.push({
          field: label,
          message: `${config.name ?? label} only starts on ${String(config.start_date).slice(0, 10)}, after ${monthLabel}.`,
        });
      if (config.end_date && config.end_date < l.period)
        notes.push({
          field: label,
          message: `${config.name ?? label} ended on ${String(config.end_date).slice(0, 10)}, before ${monthLabel}.`,
        });
    }

    if (!rule && !funderProblem) {
      const message = `${funder?.name ?? "This funder"} has no ${label.toLowerCase()} allowance rule for ${l.academicYear} (${resident ? "resident" : "non-resident"}), so ${monthLabel} cannot be projected. Add the rule on Funder Allowances first.`;
      if (category === "accommodation") warnNotes.push({ field: label, message });
      else notes.push({ field: label, message });
    }

    if (category === "accommodation") {
      const rent = alloc ? num(alloc.monthly_rate) : null;
      if (!alloc) {
        notes.push({
          field: "Accommodation",
          message: `${text(row["fullName"]) ?? "This student"} has no active room allocation in Student Living, so the accommodation amount cannot be pulled.`,
        });
      } else if (cap && rent && rent > cap) {
        amount = cap;
        source = `Lease rate R${rent.toFixed(2)} capped by the funder rule`;
      } else {
        amount = rent;
        source = rule
          ? `Lease rate from ${accommodation?.name ?? "the room allocation"} (within the funder rule)`
          : `Lease rate from ${accommodation?.name ?? "the room allocation"}`;
      }
    } else if (cap && cap > 0) {
      amount = cap;
      source = `Funder allowance rule — ${config?.name ?? label} (${funder?.name ?? "funder"}, ${l.academicYear})`;
    }

    // The category on the file drives the amount: anything typed in is ignored.
    const fileAmount = num(row["amount"]);
    if (amount != null && fileAmount != null && Math.abs(fileAmount - amount) > 0.5)
      warnNotes.push({
        field: "Amount",
        message: `The file says R${fileAmount.toFixed(2)} but the ${label.toLowerCase()} allowance projects R${amount.toFixed(2)}. The allowance amount is used.`,
      });

    const maxAllocation = config ? num(config.max_allocation) : null;
    if (amount != null && maxAllocation && amount > maxAllocation)
      warnNotes.push({
        field: label,
        message: `R${amount.toFixed(2)} is above the ${config?.name ?? label} maximum of R${maxAllocation.toFixed(2)}.`,
      });

    const derived: FundedRowInput = {
      ...row,
      category,
      amount: amount ?? undefined,
      funderName: funder?.name ?? funderName ?? undefined,
      residenceName:
        category === "accommodation"
          ? (accommodation?.name ?? text(row["residenceName"]) ?? undefined)
          : category === "tuition"
            ? (text(row["universityName"]) ?? l.university?.name ?? undefined)
            : undefined,
      invoiceReference:
        category === "tuition"
          ? (text(row["invoiceReference"]) ?? feeStatementReference(row, l.period))
          : (text(row["invoiceReference"]) ?? undefined),
      merchantCode:
        category === "accommodation"
          ? (merchant?.merchant_code ?? text(row["merchantCode"]) ?? undefined)
          : category === "tuition"
            ? (text(row["merchantCode"]) ?? undefined)
            : undefined,
      roomNumber: alloc?.rooms?.room_number ?? undefined,
      bedLabel: alloc?.bed_label ?? undefined,
      monthlyRent: alloc ? (num(alloc.monthly_rate) ?? undefined) : undefined,
      residenceStatus: resident ? "resident" : "non_resident",
      paymentPurpose: `${label}`,
    };

    return { row: derived, source, notes, warnNotes };
  });
}

/** Tuition must carry a fee statement reference; build a traceable one when the file has none. */
function feeStatementReference(row: FundedRowInput, period: string): string {
  const who =
    norm(text(row["studentNumber"])) ||
    norm(text(row["idNumber"])) ||
    norm(text(row["email"])) ||
    norm(text(row["fullName"])) ||
    "student";
  const key =
    who
      .replace(/[^a-z0-9]/gi, "")
      .toUpperCase()
      .slice(0, 12) || "STUDENT";
  return `FEE-${key}-${period.slice(0, 7).replace("-", "")}`;
}

function matchStudent(l: Lookups, row: FundedRowInput) {
  const sn = norm(text(row["studentNumber"]));
  const idn = norm(text(row["idNumber"]));
  const em = norm(text(row["email"]));
  return (
    (sn && l.students.find((s) => norm(s.student_number) === sn)) ||
    (idn && l.students.find((s) => norm(s.id_number) === idn)) ||
    (em && l.students.find((s) => norm(s.email) === em)) ||
    null
  );
}

function matchAccommodation(l: Lookups, name: string | null) {
  if (!name) return null;
  const n = norm(name);
  return l.accommodations.find((a) => norm(a.name) === n) ?? null;
}

function matchMerchant(l: Lookups, code: string | null, accommodationId: string | null) {
  const c = norm(code);
  return (
    (c && l.merchants.find((m) => norm(m.merchant_code) === c)) ||
    (accommodationId && l.merchants.find((m) => m.accommodation_id === accommodationId)) ||
    null
  );
}

function checkRow(
  l: Lookups,
  row: FundedRowInput,
  index: number,
  extra?: { source?: string; notes?: RowNote[]; warnNotes?: RowNote[] },
) {
  const errors: RowNote[] = [...(extra?.notes ?? [])];
  const warnings: RowNote[] = [...(extra?.warnNotes ?? [])];

  const base = validateRow(toBatchRow(row), index);
  base.errors.forEach((e) =>
    errors.push({ field: e.field, message: `${e.reason} ${e.correction}` }),
  );

  const student = matchStudent(l, row);
  const category = norm(text(row["category"]));
  // Tuition is paid to the institution, so its beneficiary name is not a residence.
  const residenceName = category === "tuition" ? null : text(row["residenceName"]);
  const accommodation = matchAccommodation(l, residenceName);
  const merchant = matchMerchant(l, text(row["merchantCode"]), accommodation?.id ?? null);
  const residenceStatus =
    norm(text(row["residenceStatus"])) ||
    (residenceName || category === "tuition" ? "resident" : "non_resident");

  if (residenceName && !accommodation)
    errors.push({
      field: "Residence Name",
      message: `"${residenceName}" does not match any residence on Grow-Link. Correct the name or add the residence first.`,
    });

  if (category === "accommodation") {
    const codeInFile = text(row["merchantCode"]);
    if (!residenceName)
      errors.push({
        field: "Residence Name",
        message: "Accommodation funding must name the residence it is paid to.",
      });
    if (accommodation && !merchant)
      errors.push({
        field: "Merchant Code",
        message: `No payment merchant is linked to ${accommodation.name}${
          codeInFile
            ? ` (the file gives merchant code "${codeInFile}")`
            : " (no merchant code in the file)"
        }. Upload or link the merchant for this residence, then re-run this file.`,
      });
    if (merchant && (!merchant.bank_name || !merchant.account_number_last4))
      errors.push({
        field: "Merchant Code",
        message: `${merchant.name}${merchant.merchant_code ? ` (${merchant.merchant_code})` : ""} has no banking details on file, so the accommodation line cannot be paid.`,
      });

    if (merchant && merchant.status && merchant.status !== "active")
      warnings.push({
        field: "Merchant Code",
        message: `${merchant.name} is marked ${merchant.status}.`,
      });
    if (accommodation && accommodation.accreditation_status !== "accredited")
      warnings.push({
        field: "Residence Name",
        message: `${accommodation.name} is not accredited (${accommodation.accreditation_status}).`,
      });
  }

  if (residenceStatus.startsWith("resident") && !residenceName && category !== "tuition")
    warnings.push({
      field: "Residence Status",
      message: "Marked resident but no residence is named.",
    });
  if (residenceStatus.startsWith("non") && residenceName)
    warnings.push({
      field: "Residence Status",
      message: "Marked non-resident but a residence is named.",
    });

  // Rent compared with the live room allocation.
  const amount = num(row["monthlyRent"]) ?? num(row["amount"]);
  if (student && accommodation && amount) {
    const alloc = l.allocations.find(
      (a) => a.student_id === student.id && a.rooms?.accommodation_id === accommodation.id,
    );
    if (alloc && Math.abs(Number(alloc.monthly_rate ?? 0) - amount) > 0.5)
      warnings.push({
        field: "Monthly Rent",
        message: `The file says R${amount.toFixed(2)} but the room allocation is R${Number(alloc.monthly_rate).toFixed(2)}.`,
      });
  }

  const bankName = text(row["bankName"]);
  const accountNumber = text(row["accountNumber"]);
  if ((bankName || accountNumber) && !(bankName && accountNumber))
    warnings.push({
      field: "Bank Name",
      message: "Banking details are incomplete and will not be saved.",
    });

  const hasBank = student ? l.bankAccounts.some((b) => b.student_id === student.id) : false;
  const hasProfile = student ? l.profiles.some((p) => p.student_id === student.id) : false;

  const monthly = num(row["amount"]) ?? 0;
  const months = fundingMonths(row);

  const preview: PreviewRow = {
    sourceRow: row.sourceRow ?? index + 2,
    name: text(row["fullName"]) ?? "(no name)",
    studentNumber: text(row["studentNumber"]),
    category: category || "(none)",
    amount: monthly,
    months,
    annualApproved: Math.round(monthly * months * 100) / 100,
    studentAction: student ? "update" : "create",
    bankAction: bankName && accountNumber ? (hasBank ? "update" : "create") : "none",
    profileAction: hasProfile ? "update" : "create",
    residence: residenceName,
    merchant: merchant?.name ?? null,
    source: extra?.source ?? "",
    errors,
    warnings,
  };

  return {
    preview,
    student,
    accommodation,
    merchant,
    truthyRecurring: truthy(row["recurring"], true),
  };
}

/** Identity key used to merge several spreadsheet rows into one student. */
function studentKey(row: FundedRowInput) {
  return (
    norm(text(row["studentNumber"])) ||
    norm(text(row["idNumber"])) ||
    norm(text(row["email"])) ||
    `row-${row.sourceRow ?? Math.random()}`
  );
}

const hasValue = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

/** First non-empty value wins, so later rows fill in gaps rather than blank the profile. */
function mergeRows(rows: FundedRowInput[]): FundedRowInput {
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) {
      if (!hasValue(out[k]) && hasValue(v)) out[k] = v;
    }
  }
  out["sourceRow"] = rows[0]?.sourceRow;
  return out as FundedRowInput;
}

type BuiltLine = {
  row: FundedRowInput;
  checked: ReturnType<typeof checkRow>;
  /** Set when the line belongs to a different month than the batch being loaded. */
  otherMonth: string | null;
  duplicateOf: number | null;
};

type BuiltGroup = { merged: FundedRowInput; lines: BuiltLine[] };

/**
 * Group the file by student, then expand each row into its funding lines.
 * The same student appearing on several rows (different categories or months)
 * becomes one profile and one set of de-duplicated batch lines.
 */
function buildGroups(
  l: Lookups,
  rows: FundedRowInput[],
  universityId: string,
  period: string,
): BuiltGroup[] {
  const byKey = new Map<string, FundedRowInput[]>();
  rows.forEach((r, i) => {
    const row = { ...r, sourceRow: r.sourceRow ?? i + 2 };
    const key = studentKey(row);
    const arr = byKey.get(key) ?? [];
    arr.push(row);
    byKey.set(key, arr);
  });

  const groups: BuiltGroup[] = [];
  for (const list of byKey.values()) {
    const merged = mergeRows(list);
    const lines: BuiltLine[] = [];
    const seen = new Map<string, number>();

    list.forEach((r, idx) => {
      // Category ticks, amount and month always come from this row, everything
      // else falls back to the merged student details.
      const base: Record<string, unknown> = { ...merged, sourceRow: r.sourceRow };
      for (const c of CATEGORY_COLUMNS) base[c.key] = r[c.key];
      base["category"] = r["category"];
      base["amount"] = r["amount"];
      base["periodMonth"] = r["periodMonth"];

      const rowMonthRaw = text(r["periodMonth"]);
      let rowMonth: string | null = null;
      try {
        rowMonth = rowMonthRaw ? monthStart(rowMonthRaw) : null;
      } catch {
        rowMonth = null;
      }
      const otherMonth = rowMonth && rowMonth !== period ? rowMonth : null;

      for (const d of expandStudentRow(l, base as FundedRowInput, universityId)) {
        const checked = checkRow(l, d.row, idx, {
          source: d.source,
          notes: d.notes,
          warnNotes: d.warnNotes,
        });
        const dupKey = `${norm(text(d.row["category"]))}|${rowMonth ?? period}`;
        const firstAt = seen.get(dupKey);

        if (firstAt !== undefined) {
          checked.preview.warnings.push({
            field: "Duplicate line",
            message: `The same category for this student is already on row ${firstAt}, so this line was merged and not loaded twice.`,
          });
          lines.push({ row: d.row, checked, otherMonth, duplicateOf: firstAt });
          continue;
        }
        seen.set(dupKey, r.sourceRow ?? idx + 2);

        if (otherMonth) {
          checked.preview.warnings.push({
            field: "Payment Month",
            message: `This line is for ${otherMonth.slice(0, 7)}, so it will not load into the ${period.slice(0, 7)} batch.`,
          });
        }
        lines.push({ row: d.row, checked, otherMonth, duplicateOf: null });
      }
    });

    groups.push({ merged, lines });
  }
  return groups;
}

/** The funding category record the student portal groups allocations under. */
async function ensureCategory(
  db: SupabaseClient<Database>,
  l: Lookups,
  code: string,
  funderId: string | null,
  userId: string,
): Promise<string | null> {
  const existing = pickCategoryConfig(l, code, funderId);
  if (existing) return existing.id;

  const wanted = RULE_CATEGORY[code] ?? code;
  const label = (CATEGORY_LABELS as Record<string, string>)[code] ?? code;
  const ins = await db
    .from("pay_funding_categories")
    .insert({
      code: wanted,
      name: label,
      funder_id: funderId,
      is_active: true,
      payment_frequency: "monthly",
      created_by: userId,
    })
    .select("id, code, name, funder_id, is_active, start_date, end_date, max_allocation")
    .single();
  if (ins.error || !ins.data) return null;
  l.categories.push(ins.data);
  return ins.data.id;
}

/** Create or top up the student's category allocation, with a ledger entry. */
async function upsertAllocation(
  db: SupabaseClient<Database>,
  input: {
    profileId: string;
    categoryId: string;
    approvedAmount: number;
    label: string;
    months: number;
    userId: string;
  },
): Promise<{ changed: boolean; error?: string }> {
  const { data: existing } = await db
    .from("pay_funding_allocations")
    .select("id, approved_amount, paid_amount, committed_amount")
    .eq("profile_id", input.profileId)
    .eq("category_id", input.categoryId)
    .maybeSingle();

  if (existing) {
    const current = Number(existing.approved_amount ?? 0);
    const floor = Number(existing.paid_amount ?? 0) + Number(existing.committed_amount ?? 0);
    if (Math.abs(current - input.approvedAmount) < 0.5) return { changed: false };
    if (input.approvedAmount < floor)
      return {
        changed: false,
        error: `${input.label} is already committed or paid up to R${floor.toFixed(2)}, so it cannot be reduced to R${input.approvedAmount.toFixed(2)}.`,
      };
    const upd = await db
      .from("pay_funding_allocations")
      .update({ approved_amount: input.approvedAmount, payment_frequency: "monthly" })
      .eq("id", existing.id);
    if (upd.error) return { changed: false, error: upd.error.message };
    await db.from("pay_student_ledger_entries").insert({
      profile_id: input.profileId,
      allocation_id: existing.id,
      entry_type: "adjustment",
      amount: Math.round((input.approvedAmount - current) * 100) / 100,
      description: `${input.label} allocation updated from the funded student upload`,
      created_by: input.userId,
    });
    return { changed: true };
  }

  const ins = await db
    .from("pay_funding_allocations")
    .insert({
      profile_id: input.profileId,
      category_id: input.categoryId,
      approved_amount: input.approvedAmount,
      payment_frequency: "monthly",
      notes: `Funded student upload — ${input.months} month(s)`,
      created_by: input.userId,
    })
    .select("id")
    .single();
  if (ins.error) return { changed: false, error: ins.error.message };

  await db.from("pay_student_ledger_entries").insert({
    profile_id: input.profileId,
    allocation_id: ins.data.id,
    entry_type: "allocation",
    amount: input.approvedAmount,
    description: `${input.label} funding approved from the funded student upload`,
    created_by: input.userId,
  });
  return { changed: true };
}

export async function previewFundedUpload(
  ctx: Ctx,
  input: {
    universityId: string;
    funderId?: string | null;
    periodMonth: string;
    rows: FundedRowInput[];
  },
): Promise<PreviewResult> {
  await assertPayUploadAccess(ctx);
  const period = monthStart(input.periodMonth);
  const l = await loadLookups(
    input.universityId,
    Number(period.slice(0, 4)),
    period,
    input.funderId ?? null,
  );

  const groups = buildGroups(l, input.rows, input.universityId, period);
  const rows = groups.flatMap((g) => g.lines.map((line) => line.checked.preview));

  // Residence -> merchant mapping audit, one entry per residence named in the file.
  const auditMap = new Map<string, MerchantAuditRow>();
  for (const group of groups) {
    for (const line of group.lines) {
      const residenceName = text(line.row["residenceName"]);
      if (!residenceName) continue;
      const key = norm(residenceName);
      const acc = line.checked.accommodation;
      const m = line.checked.merchant;
      const rowNo = line.checked.preview.sourceRow;
      const existing = auditMap.get(key);
      if (existing) {
        if (!existing.rows.includes(rowNo)) existing.rows.push(rowNo);
        continue;
      }
      auditMap.set(key, {
        residenceName,
        rows: [rowNo],
        accommodationName: acc?.name ?? null,
        accreditationStatus: acc?.accreditation_status ?? null,
        merchantCodeInFile: text(line.row["merchantCode"]),
        merchantCode: m?.merchant_code ?? null,
        merchantName: m?.name ?? null,
        merchantStatus: m?.status ?? null,
        bankName: m?.bank_name ?? null,
        accountHolder: m?.account_holder ?? null,
        accountLast4: m?.account_number_last4 ?? null,
        bankStatus: m?.bank_status ?? null,
        outcome: !acc ? "no_residence" : m ? "matched" : "no_merchant",
        bankVerified: Boolean(
          m?.bank_name && m?.account_number_last4 && norm(m?.bank_status ?? "") === "verified",
        ),
      });
    }
  }

  return {
    periodMonth: period,
    universityName: l.university?.name ?? "Selected institution",
    rows,
    merchantAudit: [...auditMap.values()].sort((a, b) =>
      a.residenceName.localeCompare(b.residenceName),
    ),
    total: rows.length,
    blocked: rows.filter((r) => r.errors.length).length,
    warned: rows.filter((r) => !r.errors.length && r.warnings.length).length,
    ready: rows.filter((r) => !r.errors.length && !r.warnings.length).length,
  };
}

export async function applyFundedUpload(
  ctx: Ctx,
  input: {
    universityId: string;
    funderId?: string | null;
    periodMonth: string;
    rows: FundedRowInput[];
  },
): Promise<ApplyResult> {
  await assertPayUploadAccess(ctx);
  const period = monthStart(input.periodMonth);
  const db = await admin();
  const l = await loadLookups(
    input.universityId,
    Number(period.slice(0, 4)),
    period,
    input.funderId ?? null,
  );

  const errors: RowError[] = [];
  const batchRows: BatchRowInput[] = [];
  const links: Record<
    number,
    { studentId?: string | null; merchantId?: string | null; accommodationId?: string | null }
  > = {};
  /** Synthetic line number -> the spreadsheet row it came from. */
  const lineOrigin: Record<number, number> = {};
  let lineSeq = 1;
  let studentsCreated = 0;
  let studentsUpdated = 0;
  let bankAccounts = 0;
  let profiles = 0;
  let allocationsSaved = 0;

  const academicYear = Number(period.slice(0, 4));
  const groups = buildGroups(l, input.rows, input.universityId, period);

  for (const group of groups) {
    group.lines
      .filter((line) => line.checked.preview.errors.length)
      .forEach((line) =>
        line.checked.preview.errors.forEach((e) =>
          errors.push({
            row: line.checked.preview.sourceRow,
            field: e.field,
            reason: e.message,
            correction: "Correct the row and upload again.",
          }),
        ),
      );

    const loadable = group.lines.filter(
      (line) => !line.checked.preview.errors.length && !line.duplicateOf && !line.otherMonth,
    );
    const usable = group.lines.filter((line) => !line.checked.preview.errors.length);
    if (!usable.length) continue;

    const raw = group.merged;
    const checked = usable[0]!.checked;
    const rowNo = raw.sourceRow ?? usable[0]!.checked.preview.sourceRow;

    const action = norm(text(raw["recordAction"])) || "add";
    const fullName = text(raw["fullName"]) ?? "";
    const [firstName, ...rest] = fullName.split(/\s+/);
    const studentNumber = text(raw["studentNumber"]);
    const idNumber = text(raw["idNumber"]);
    const email = text(raw["email"]);
    const phone = text(raw["mobileNumber"]);
    const course = text(raw["qualification"]);
    const yearOfStudy = num(raw["yearOfStudy"]);
    const nsfasReference = text(raw["sponsorReference"]);
    const studentPayload: TablesInsert<"students"> = {
      first_name: firstName || fullName || "Student",
      last_name: rest.join(" ") || "",
      ...(studentNumber === null ? {} : { student_number: studentNumber }),
      ...(idNumber === null ? {} : { id_number: idNumber }),
      ...(email === null ? {} : { email }),
      ...(phone === null ? {} : { phone }),
      ...(course === null ? {} : { course }),
      ...(yearOfStudy === null ? {} : { year_of_study: yearOfStudy }),
      ...(nsfasReference === null ? {} : { nsfas_reference: nsfasReference }),
    };

    let studentId = checked.student?.id;
    if (studentId) {
      const up = await db.from("students").update(studentPayload).eq("id", studentId);
      if (up.error) {
        errors.push({
          row: rowNo,
          field: "Student",
          reason: up.error.message,
          correction: "Check the student details.",
        });
        continue;
      }
      studentsUpdated++;
    } else {
      const ins = await db
        .from("students")
        .insert({ ...studentPayload, created_by: ctx.userId })
        .select("id, student_number, id_number, email, first_name, last_name")
        .single();
      if (ins.error) {
        errors.push({
          row: rowNo,
          field: "Student",
          reason: ins.error.message,
          correction: "Check the student details.",
        });
        continue;
      }
      studentId = ins.data.id as string;
      l.students.push(ins.data);
      studentsCreated++;
    }

    // Record Action: suspend / remove takes the student off future payments
    // without touching money already paid, and skips the rest of the row.
    if (["suspend", "remove", "withdraw", "withdrawn", "delete"].includes(action)) {
      const { error: suspendError } = await db
        .from("pay_student_funding_profiles")
        .update({
          funding_status: "suspended",
          suspension_reason: text(raw["amendmentReason"]) ?? `Record Action: ${action}`,
          suspended_at: new Date().toISOString(),
          suspended_by: ctx.userId,
        })
        .eq("student_id", studentId);
      if (suspendError)
        errors.push({
          row: rowNo,
          field: "Record Action",
          reason: suspendError.message,
          correction: "Check the student has an existing funded record.",
        });
      continue;
    }

    // Banking details (only the last four digits are stored).
    const bankName = text(raw["bankName"]);
    const accountNumber = text(raw["accountNumber"])?.replace(/[\s-]/g, "") ?? null;
    if (bankName && accountNumber) {
      const bankPayload = {
        student_id: studentId,
        bank_name: bankName,
        account_holder: text(raw["accountHolder"]) ?? fullName,
        account_number_last4: accountNumber.slice(-4),
        account_type: text(raw["accountType"]),
        branch_code: text(raw["branchCode"]),
        status: norm(text(raw["bankStatus"])) === "verified" ? "verified" : "pending",
      };
      const existing = l.bankAccounts.find((b) => b.student_id === studentId);
      if (existing) {
        const updated = await db
          .from("pay_student_bank_accounts")
          .update(bankPayload)
          .eq("id", existing.id);
        if (updated.error) {
          errors.push({
            row: rowNo,
            field: "Banking",
            reason: updated.error.message,
            correction: "Check the banking details.",
          });
        } else {
          bankAccounts++;
        }
      } else {
        const inserted = await db
          .from("pay_student_bank_accounts")
          .insert({ ...bankPayload, created_by: ctx.userId })
          .select("id, student_id")
          .single();
        if (inserted.error) {
          errors.push({
            row: rowNo,
            field: "Banking",
            reason: inserted.error.message,
            correction: "Check the banking details.",
          });
        } else {
          l.bankAccounts.push(inserted.data);
          bankAccounts++;
        }
      }
    }

    // Funding profile.
    const funderName = text(raw["funderName"]);
    let funderId = input.funderId ?? null;
    if (funderName) {
      const f = await db.from("funders").select("id").ilike("name", funderName).maybeSingle();
      if (f.data?.id) funderId = f.data.id;
    }
    if (funderId) {
      const accommodationId =
        usable.find((line) => line.checked.accommodation?.id)?.checked.accommodation?.id ?? null;
      const profilePayload: TablesInsert<"pay_student_funding_profiles"> = {
        student_id: studentId,
        funder_id: funderId,
        university_id: input.universityId,
        academic_year: Number(text(raw["academicYear"])) || academicYear,
        accommodation_id: accommodationId,
        residence_status: norm(text(raw["residenceStatus"])).startsWith("non")
          ? "non_resident"
          : "resident",
        funding_programme: text(raw["programmeCode"]) ?? text(raw["academicTerm"]),
        qualification: text(raw["qualification"]),
        year_of_study: num(raw["yearOfStudy"]),
        funding_start: text(raw["startDate"]),
        funding_end: text(raw["endDate"]),
      };
      // A re-upload must not quietly un-suspend someone who was taken off the
      // list; only a new record, or an explicit reinstate, sets them active.
      if (action !== "update") profilePayload["funding_status"] = "active";
      const existing = l.profiles.find(
        (p) =>
          p.student_id === studentId &&
          p.funder_id === funderId &&
          Number(p.academic_year) === profilePayload.academic_year,
      );
      let profileId = existing?.id;
      let profileError: string | null = null;
      if (existing) {
        const updated = await db
          .from("pay_student_funding_profiles")
          .update(
            action === "reinstate"
              ? {
                  ...profilePayload,
                  funding_status: "active",
                  suspension_reason: null,
                  suspended_at: null,
                  suspended_by: null,
                }
              : profilePayload,
          )
          .eq("id", existing.id);
        if (updated.error) profileError = updated.error.message;
      } else {
        const inserted = await db
          .from("pay_student_funding_profiles")
          .insert({ ...profilePayload, created_by: ctx.userId })
          .select("id, student_id, funder_id, academic_year")
          .single();
        if (inserted.error) {
          profileError = inserted.error.message;
        } else {
          l.profiles.push(inserted.data);
          profileId = inserted.data.id;
        }
      }
      if (profileError) {
        errors.push({
          row: rowNo,
          field: "Funding profile",
          reason: profileError,
          correction: "Check the funder and academic year.",
        });
      } else {
        profiles++;

        if (profileId) {
          // Mirror every funded category onto the profile so the student's own
          // funding page shows exactly what this upload approved.
          const seenCategory = new Set<string>();
          for (const line of usable) {
            const code = norm(text(line.row["category"]));
            if (!code || seenCategory.has(code)) continue;
            seenCategory.add(code);

            const monthly = num(line.row["amount"]) ?? 0;
            if (monthly <= 0) continue;
            const months = fundingMonths(line.row);
            const approved = Math.round(monthly * months * 100) / 100;

            const categoryId = await ensureCategory(db, l, code, funderId, ctx.userId);
            if (!categoryId) continue;

            const saved = await upsertAllocation(db, {
              profileId,
              categoryId,
              approvedAmount: approved,
              label: CATEGORY_LABELS[code as keyof typeof CATEGORY_LABELS] ?? code,
              months,
              userId: ctx.userId,
            });
            if (saved.error) {
              errors.push({
                row: line.checked.preview.sourceRow,
                field: "Funding allocation",
                reason: saved.error,
                correction: "Check the funding category set-up for this funder.",
              });
            } else if (saved.changed) {
              allocationsSaved++;
            }
          }
        }
      }
    }

    for (const line of loadable) {
      const built = toBatchRow(line.row);
      const key = lineSeq++;
      built.sourceRow = key;
      lineOrigin[key] = line.checked.preview.sourceRow;
      links[key] = {
        studentId: studentId ?? null,
        merchantId: line.checked.merchant?.id ?? null,
        accommodationId: line.checked.accommodation?.id ?? null,
      };
      batchRows.push(built);
    }
  }

  const { openMonthlyBatch, uploadBatchRows } = await import("@/lib/pay-batches.server");
  const batch = await openMonthlyBatch(ctx, {
    universityId: input.universityId,
    periodMonth: period,
    funderId: input.funderId ?? null,
  });

  let linesAccepted = 0;
  let linesRejected = 0;
  if (batchRows.length) {
    const upload = await uploadBatchRows(ctx, { batchId: batch.id, rows: batchRows, links });
    linesAccepted = upload.accepted;
    linesRejected = upload.rejected + upload.duplicates;
    errors.push(...upload.errors.map((e) => ({ ...e, row: lineOrigin[e.row] ?? e.row })));
  }

  return {
    batchId: batch.id,
    batchCreated: batch.created,
    studentsCreated,
    studentsUpdated,
    bankAccounts,
    profiles,
    allocations: allocationsSaved,
    linesAccepted,
    linesRejected,
    errors,
  };
}
