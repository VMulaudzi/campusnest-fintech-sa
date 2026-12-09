/**
 * Grow-Link Pay — staff funding overview.
 *
 * One read that answers "who is funded where, what was approved and what has
 * actually been paid", grouped by residence so staff never have to open each
 * student's page. Visibility follows the same scope rule as the rest of Pay:
 * platform finance staff see everything, a funder only its own students and
 * university staff only their own institution.
 */
import { resolveScope, type EscrowScope } from "@/lib/pay-escrow.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Tables } from "@/integrations/supabase/types";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const num = (v: unknown) => Number(v ?? 0);

export type OverviewCategory = {
  categoryId: string;
  name: string;
  approved: number;
  paid: number;
  available: number;
};

export type OverviewStudent = {
  profileId: string;
  studentId: string;
  name: string;
  studentNumber: string | null;
  funderName: string | null;
  universityName: string | null;
  academicYear: number;
  residenceStatus: string;
  fundingStatus: string;
  roomLabel: string | null;
  approved: number;
  paid: number;
  available: number;
  categories: OverviewCategory[];
  payouts: { pending: number; released: number; settled: number; failed: number };
};

export type OverviewResidence = {
  accommodationId: string | null;
  name: string;
  universityName: string | null;
  merchantName: string | null;
  merchantBankStatus: string | null;
  students: OverviewStudent[];
  approved: number;
  paid: number;
  available: number;
  pendingPayouts: number;
  settledPayouts: number;
};

export type FundingOverview = {
  scope: EscrowScope;
  academicYears: number[];
  academicYear: number | null;
  funders: { id: string; name: string }[];
  universities: { id: string; name: string }[];
  residences: OverviewResidence[];
  totals: {
    students: number;
    residences: number;
    approved: number;
    paid: number;
    available: number;
    pendingPayouts: number;
    settledPayouts: number;
    unbankedResidences: number;
  };
};

export type OverviewFilters = {
  academicYear?: number | null;
  funderId?: string | null;
  universityId?: string | null;
  fundingStatus?: string | null;
};

const availableOf = (
  a: Pick<
    Tables<"pay_funding_allocations">,
    | "approved_amount"
    | "adjustments"
    | "paid_amount"
    | "committed_amount"
    | "expired_amount"
    | "reversed_amount"
  >,
) =>
  num(a.approved_amount) +
  num(a.adjustments) -
  num(a.paid_amount) -
  num(a.committed_amount) -
  num(a.expired_amount) +
  num(a.reversed_amount);

export async function loadFundingOverview(
  ctx: Ctx,
  filters: OverviewFilters,
): Promise<FundingOverview> {
  const scope = await resolveScope(ctx);
  const db = await admin();

  const empty = (years: number[] = []): FundingOverview => ({
    scope,
    academicYears: years,
    academicYear: filters.academicYear ?? null,
    funders: [],
    universities: [],
    residences: [],
    totals: {
      students: 0,
      residences: 0,
      approved: 0,
      paid: 0,
      available: 0,
      pendingPayouts: 0,
      settledPayouts: 0,
      unbankedResidences: 0,
    },
  });

  if (!scope.isAdmin && !scope.funderIds.length && !scope.universityIds.length) return empty();

  let q = db
    .from("pay_student_funding_profiles")
    .select(
      "id, student_id, funder_id, university_id, accommodation_id, academic_year, residence_status, funding_status, students(first_name, last_name, student_number), funders(name), universities(name), accommodations(name), pay_funding_allocations(approved_amount, adjustments, committed_amount, paid_amount, reversed_amount, expired_amount, category_id, pay_funding_categories(name))",
    )
    .limit(2000);

  if (filters.academicYear) q = q.eq("academic_year", filters.academicYear);
  if (filters.funderId) q = q.eq("funder_id", filters.funderId);
  if (filters.universityId) q = q.eq("university_id", filters.universityId);
  if (filters.fundingStatus) q = q.eq("funding_status", filters.fundingStatus);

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
  const years = Array.from(new Set(profiles.map((p) => p.academic_year).filter(Boolean))).sort(
    (a, b) => b - a,
  );
  const studentIds = Array.from(new Set(profiles.map((p) => p.student_id).filter(Boolean)));
  const accommodationIds = Array.from(
    new Set(profiles.map((p) => p.accommodation_id).filter(Boolean)),
  );

  const [payoutsRes, merchantsRes, allocRes] = await Promise.all([
    studentIds.length
      ? db
          .from("pay_student_payouts")
          .select("student_id, gross_amount, net_amount, status, settlement_status")
          .in("student_id", studentIds)
          .limit(10000)
      : Promise.resolve({ data: [] }),
    accommodationIds.length
      ? db
          .from("pay_merchants")
          .select("accommodation_id, name, bank_status, status")
          .in("accommodation_id", accommodationIds)
      : Promise.resolve({ data: [] }),
    studentIds.length
      ? db
          .from("allocations")
          .select("student_id, status, rooms(room_number, accommodation_id)")
          .in("student_id", studentIds)
          .eq("status", "active")
          .limit(5000)
      : Promise.resolve({ data: [] }),
  ]);

  const payoutsByStudent = new Map<
    string,
    { pending: number; released: number; settled: number; failed: number }
  >();
  for (const p of payoutsRes.data ?? []) {
    if (!p.student_id) continue;
    const cur = payoutsByStudent.get(p.student_id) ?? {
      pending: 0,
      released: 0,
      settled: 0,
      failed: 0,
    };
    const amount = num(p.net_amount) || num(p.gross_amount);
    const status = String(p.status ?? "");
    const settlement = String(p.settlement_status ?? "");
    if (status === "failed" || status === "reversed" || settlement === "failed")
      cur.failed += amount;
    else if (settlement === "settled" || status === "settled" || status === "paid")
      cur.settled += amount;
    else if (status === "released") cur.released += amount;
    else cur.pending += amount;
    payoutsByStudent.set(p.student_id, cur);
  }

  const merchantByAccommodation = new Map<string, NonNullable<typeof merchantsRes.data>[number]>();
  for (const m of merchantsRes.data ?? []) {
    if (m.accommodation_id && !merchantByAccommodation.has(m.accommodation_id))
      merchantByAccommodation.set(m.accommodation_id, m);
  }

  const roomByStudent = new Map<string, string>();
  for (const a of allocRes.data ?? []) {
    if (a.student_id && a.rooms?.room_number)
      roomByStudent.set(a.student_id, String(a.rooms.room_number));
  }

  const groups = new Map<string, OverviewResidence>();

  for (const p of profiles) {
    const allocations = p.pay_funding_allocations ?? [];
    const categories: OverviewCategory[] = allocations.map((a) => ({
      categoryId: a.category_id,
      name: a.pay_funding_categories?.name ?? "Category",
      approved: num(a.approved_amount) + num(a.adjustments),
      paid: num(a.paid_amount),
      available: availableOf(a),
    }));

    const student: OverviewStudent = {
      profileId: p.id,
      studentId: p.student_id,
      name: [p.students?.first_name, p.students?.last_name].filter(Boolean).join(" ") || "Student",
      studentNumber: p.students?.student_number ?? null,
      funderName: p.funders?.name ?? null,
      universityName: p.universities?.name ?? null,
      academicYear: p.academic_year,
      residenceStatus: p.residence_status,
      fundingStatus: p.funding_status,
      roomLabel: roomByStudent.get(p.student_id) ?? null,
      approved: categories.reduce((t, c) => t + c.approved, 0),
      paid: categories.reduce((t, c) => t + c.paid, 0),
      available: categories.reduce((t, c) => t + c.available, 0),
      categories: categories.sort((a, b) => a.name.localeCompare(b.name)),
      payouts: payoutsByStudent.get(p.student_id) ?? {
        pending: 0,
        released: 0,
        settled: 0,
        failed: 0,
      },
    };

    const key = p.accommodation_id ?? "__none__";
    const merchant = p.accommodation_id ? merchantByAccommodation.get(p.accommodation_id) : null;
    const group =
      groups.get(key) ??
      ({
        accommodationId: p.accommodation_id ?? null,
        name: p.accommodations?.name ?? "No residence recorded",
        universityName: p.universities?.name ?? null,
        merchantName: merchant?.name ?? null,
        merchantBankStatus: merchant?.bank_status ?? null,
        students: [],
        approved: 0,
        paid: 0,
        available: 0,
        pendingPayouts: 0,
        settledPayouts: 0,
      } as OverviewResidence);

    group.students.push(student);
    group.approved += student.approved;
    group.paid += student.paid;
    group.available += student.available;
    group.pendingPayouts += student.payouts.pending + student.payouts.released;
    group.settledPayouts += student.payouts.settled;
    groups.set(key, group);
  }

  const residences = Array.from(groups.values())
    .map((g) => ({ ...g, students: g.students.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.approved - a.approved || a.name.localeCompare(b.name));

  return {
    scope,
    academicYears: years,
    academicYear: filters.academicYear ?? null,
    funders: (fundersRes.data ?? []).filter((f) => scope.isAdmin || scope.funderIds.includes(f.id)),
    universities: (unisRes.data ?? []).filter(
      (u) => scope.isAdmin || scope.universityIds.includes(u.id) || scope.funderIds.length > 0,
    ),
    residences,
    totals: {
      students: profiles.length,
      residences: residences.length,
      approved: residences.reduce((t, r) => t + r.approved, 0),
      paid: residences.reduce((t, r) => t + r.paid, 0),
      available: residences.reduce((t, r) => t + r.available, 0),
      pendingPayouts: residences.reduce((t, r) => t + r.pendingPayouts, 0),
      settledPayouts: residences.reduce((t, r) => t + r.settledPayouts, 0),
      unbankedResidences: residences.filter(
        (r) => r.accommodationId && r.merchantBankStatus !== "verified",
      ).length,
    },
  };
}
