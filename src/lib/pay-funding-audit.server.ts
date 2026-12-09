/**
 * Grow-Link Pay — funded student audit.
 *
 * One flat row per funded student so staff can review every record at once:
 * who funds them, which merchant is paid for their residence, whether both
 * bank sides are verified, and every validation problem that would stop a
 * payment. Scope follows the rest of Pay: platform finance sees everything,
 * a funder only its own students and university staff only their institution.
 */
import { resolveScope, type EscrowScope } from "@/lib/pay-escrow.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = AuthenticatedSessionContext;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const num = (v: unknown) => Number(v ?? 0);

export type AuditIssue = { severity: "blocking" | "warning"; field: string; message: string };

export type AuditRow = {
  profileId: string;
  studentId: string;
  name: string;
  studentNumber: string | null;
  funderName: string | null;
  universityName: string | null;
  academicYear: number;
  residenceStatus: string;
  fundingStatus: string;
  residenceName: string | null;
  roomLabel: string | null;
  merchantName: string | null;
  merchantCode: string | null;
  merchantStatus: string | null;
  merchantBankStatus: string | null;
  merchantBank: string | null;
  studentBank: string | null;
  studentBankStatus: string | null;
  categories: { name: string; approved: number; paid: number }[];
  approved: number;
  paid: number;
  result: "ready" | "warning" | "blocked";
  issues: AuditIssue[];
};

export type FundingAudit = {
  scope: EscrowScope;
  academicYears: number[];
  academicYear: number | null;
  funders: { id: string; name: string }[];
  universities: { id: string; name: string }[];
  rows: AuditRow[];
  totals: {
    rows: number;
    ready: number;
    warning: number;
    blocked: number;
    approved: number;
    paid: number;
  };
};

export type AuditFilters = {
  academicYear?: number | null;
  funderId?: string | null;
  universityId?: string | null;
  result?: "ready" | "warning" | "blocked" | null;
};

export async function loadFundingAudit(ctx: Ctx, filters: AuditFilters): Promise<FundingAudit> {
  const scope = await resolveScope(ctx);
  const db = await admin();

  const base: FundingAudit = {
    scope,
    academicYears: [],
    academicYear: filters.academicYear ?? null,
    funders: [],
    universities: [],
    rows: [],
    totals: { rows: 0, ready: 0, warning: 0, blocked: 0, approved: 0, paid: 0 },
  };

  if (!scope.isAdmin && !scope.funderIds.length && !scope.universityIds.length) return base;

  let q = db
    .from("pay_student_funding_profiles")
    .select(
      "id, student_id, funder_id, university_id, accommodation_id, academic_year, residence_status, funding_status, students(first_name, last_name, student_number), funders(name), universities(name), accommodations(name), pay_funding_allocations(approved_amount, adjustments, paid_amount, pay_funding_categories(name))",
    )
    .limit(2000);

  if (filters.academicYear) q = q.eq("academic_year", filters.academicYear);
  if (filters.funderId) q = q.eq("funder_id", filters.funderId);
  if (filters.universityId) q = q.eq("university_id", filters.universityId);
  if (!scope.isAdmin) {
    q = q.or(
      [
        ...scope.funderIds.map((id) => `funder_id.eq.${id}`),
        ...scope.universityIds.map((id) => `university_id.eq.${id}`),
      ].join(","),
    );
  }

  const [profilesRes, fundersRes, unisRes] = await Promise.all([
    q,
    db.from("funders").select("id, name").order("name"),
    db.from("universities").select("id, name").order("name"),
  ]);
  if (profilesRes.error) throw new Error(profilesRes.error.message);

  const profiles = profilesRes.data ?? [];
  const studentIds = Array.from(new Set(profiles.map((p) => p.student_id).filter(Boolean)));
  const accommodationIds = Array.from(
    new Set(profiles.map((p) => p.accommodation_id).filter(Boolean)),
  );

  const [merchantsRes, bankRes, allocRes] = await Promise.all([
    accommodationIds.length
      ? db
          .from("pay_merchants")
          .select(
            "accommodation_id, name, merchant_code, status, bank_status, bank_name, account_number_last4",
          )
          .in("accommodation_id", accommodationIds)
      : Promise.resolve({ data: [] }),
    studentIds.length
      ? db
          .from("pay_student_bank_accounts")
          .select("student_id, bank_name, account_number_last4, status")
          .in("student_id", studentIds)
      : Promise.resolve({ data: [] }),
    studentIds.length
      ? db
          .from("allocations")
          .select("student_id, status, rooms(room_number, accommodation_id, accommodations(name))")
          .in("student_id", studentIds)
          .eq("status", "active")
          .limit(5000)
      : Promise.resolve({ data: [] }),
  ]);

  const merchantByAccommodation = new Map<string, NonNullable<typeof merchantsRes.data>[number]>();
  for (const m of merchantsRes.data ?? []) {
    if (m.accommodation_id && !merchantByAccommodation.has(m.accommodation_id))
      merchantByAccommodation.set(m.accommodation_id, m);
  }
  const bankByStudent = new Map<string, NonNullable<typeof bankRes.data>[number]>();
  for (const b of bankRes.data ?? []) {
    const current = bankByStudent.get(b.student_id);
    if (!current || String(b.status) === "verified") bankByStudent.set(b.student_id, b);
  }
  const allocByStudent = new Map<string, NonNullable<typeof allocRes.data>[number]>();
  for (const a of allocRes.data ?? []) {
    if (a.student_id && !allocByStudent.has(a.student_id)) allocByStudent.set(a.student_id, a);
  }

  const rows: AuditRow[] = profiles.map((p) => {
    const allocations = p.pay_funding_allocations ?? [];
    const categories = allocations.map((a) => ({
      name: a.pay_funding_categories?.name ?? "Category",
      approved: num(a.approved_amount) + num(a.adjustments),
      paid: num(a.paid_amount),
    }));
    const approved = categories.reduce((s, c) => s + c.approved, 0);
    const paid = categories.reduce((s, c) => s + c.paid, 0);

    const alloc = allocByStudent.get(p.student_id);
    const accommodationId = p.accommodation_id ?? alloc?.rooms?.accommodation_id ?? null;
    const residenceName = p.accommodations?.name ?? alloc?.rooms?.accommodations?.name ?? null;
    const merchant = accommodationId
      ? (merchantByAccommodation.get(accommodationId) ?? null)
      : null;
    const bank = bankByStudent.get(p.student_id) ?? null;

    const issues: AuditIssue[] = [];
    if (!p.funder_id)
      issues.push({
        severity: "blocking",
        field: "Funder",
        message: "No funder is linked to this student, so no allowance can be released.",
      });
    if (!p.university_id)
      issues.push({
        severity: "warning",
        field: "Institution",
        message: "No institution is linked, so institution reporting will miss this student.",
      });
    if (!categories.length)
      issues.push({
        severity: "blocking",
        field: "Allowances",
        message: "No funding categories are approved for this student yet.",
      });
    else if (approved <= 0)
      issues.push({
        severity: "blocking",
        field: "Allowances",
        message: "Approved allowance amounts add up to zero.",
      });
    if (String(p.funding_status) === "suspended")
      issues.push({
        severity: "blocking",
        field: "Funding status",
        message: "Funding is suspended, so payments are held.",
      });

    const resident = String(p.residence_status ?? "").startsWith("resident");
    const needsMerchant = resident || !!accommodationId;
    if (needsMerchant) {
      if (!residenceName)
        issues.push({
          severity: "warning",
          field: "Residence",
          message: "No residence is recorded for this funded student.",
        });
      if (!merchant) {
        issues.push({
          severity: "blocking",
          field: "Merchant",
          message: `${residenceName ?? "This residence"} has no payment merchant, so rent cannot be paid.`,
        });
      } else {
        if (String(merchant.status) !== "active")
          issues.push({
            severity: "blocking",
            field: "Merchant",
            message: `${merchant.name} is not active.`,
          });
        if (String(merchant.bank_status) !== "verified")
          issues.push({
            severity: "blocking",
            field: "Merchant bank",
            message: `${merchant.name}'s bank details are ${merchant.bank_status ?? "missing"}.`,
          });
      }
    }

    if (!bank)
      issues.push({
        severity: "warning",
        field: "Student bank",
        message:
          "No bank account is captured for this student, so cash allowances cannot be paid out.",
      });
    else if (String(bank.status) !== "verified")
      issues.push({
        severity: "warning",
        field: "Student bank",
        message: `The student's bank account is ${bank.status ?? "unverified"}.`,
      });

    const result: AuditRow["result"] = issues.some((i) => i.severity === "blocking")
      ? "blocked"
      : issues.length
        ? "warning"
        : "ready";

    const student = p.students ?? {};
    return {
      profileId: p.id,
      studentId: p.student_id,
      name: [student.first_name, student.last_name].filter(Boolean).join(" ") || "Unnamed student",
      studentNumber: student.student_number ?? null,
      funderName: p.funders?.name ?? null,
      universityName: p.universities?.name ?? null,
      academicYear: p.academic_year,
      residenceStatus: p.residence_status ?? "",
      fundingStatus: p.funding_status ?? "",
      residenceName,
      roomLabel: alloc?.rooms?.room_number ? String(alloc.rooms.room_number) : null,
      merchantName: merchant?.name ?? null,
      merchantCode: merchant?.merchant_code ?? null,
      merchantStatus: merchant?.status ?? null,
      merchantBankStatus: merchant?.bank_status ?? null,
      merchantBank: merchant?.bank_name
        ? `${merchant.bank_name}${merchant.account_number_last4 ? ` ····${merchant.account_number_last4}` : ""}`
        : null,
      studentBank: bank?.bank_name
        ? `${bank.bank_name}${bank.account_number_last4 ? ` ····${bank.account_number_last4}` : ""}`
        : null,
      studentBankStatus: bank?.status ?? null,
      categories,
      approved,
      paid,
      result,
      issues,
    };
  });

  const filtered = filters.result ? rows.filter((r) => r.result === filters.result) : rows;
  filtered.sort(
    (a, b) =>
      (a.residenceName ?? "zzz").localeCompare(b.residenceName ?? "zzz") ||
      a.name.localeCompare(b.name),
  );

  return {
    scope,
    academicYears: Array.from(new Set(profiles.map((p) => p.academic_year).filter(Boolean))).sort(
      (a, b) => b - a,
    ),
    academicYear: filters.academicYear ?? null,
    funders: fundersRes.data ?? [],
    universities: unisRes.data ?? [],
    rows: filtered,
    totals: {
      rows: filtered.length,
      ready: rows.filter((r) => r.result === "ready").length,
      warning: rows.filter((r) => r.result === "warning").length,
      blocked: rows.filter((r) => r.result === "blocked").length,
      approved: filtered.reduce((s, r) => s + r.approved, 0),
      paid: filtered.reduce((s, r) => s + r.paid, 0),
    },
  };
}
