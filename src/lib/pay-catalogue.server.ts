/**
 * Grow-Link Pay — funding catalogue and student funding structure.
 *
 * Phase 1 of the funding specification: configurable funding categories, a
 * funding profile per funded student, the approved allocation per category and
 * the permanent student funding ledger.
 *
 * Visibility follows the same rule as escrow: platform finance staff see
 * everything, a funder only its own students, university staff only their own
 * institution.
 */
import { resolveScope, type EscrowScope } from "@/lib/pay-escrow.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Database, Tables } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type FundingCategory = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  funderId: string | null;
  funderName: string | null;
  eligibleBeneficiaries: string[];
  maxAllocation: number | null;
  paymentFrequency: string;
  paymentDestination: string;
  requiresApproval: boolean;
  cashWithdrawalAllowed: boolean;
  merchantRestricted: boolean;
  startDate: string | null;
  endDate: string | null;
  documentsRequired: string[];
  transfersAllowed: boolean;
  sortOrder: number;
  isActive: boolean;
};

export type CategoryInput = {
  id?: string | null;
  code: string;
  name: string;
  description?: string | null;
  funderId?: string | null;
  eligibleBeneficiaries: string[];
  maxAllocation?: number | null;
  paymentFrequency: string;
  paymentDestination: string;
  requiresApproval: boolean;
  cashWithdrawalAllowed: boolean;
  merchantRestricted: boolean;
  startDate?: string | null;
  endDate?: string | null;
  documentsRequired: string[];
  transfersAllowed: boolean;
  sortOrder?: number | null;
  isActive: boolean;
};

export type AllocationLine = {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryCode: string;
  approvedAmount: number;
  adjustments: number;
  committedAmount: number;
  paidAmount: number;
  reversedAmount: number;
  expiredAmount: number;
  availableBalance: number;
  paymentFrequency: string;
  status: string;
  notes: string | null;
};

export type FundingProfile = {
  id: string;
  studentId: string;
  studentName: string;
  studentNumber: string | null;
  idNumber: string | null;
  funderId: string;
  funderName: string | null;
  universityId: string | null;
  universityName: string | null;
  accommodationId: string | null;
  accommodationName: string | null;
  academicYear: number;
  fundingProgramme: string | null;
  qualification: string | null;
  faculty: string | null;
  yearOfStudy: number | null;
  residenceStatus: string;
  fundingStatus: string;
  suspensionReason: string | null;
  fundingStart: string | null;
  fundingEnd: string | null;
  notes: string | null;
  allocations: AllocationLine[];
  totals: {
    approved: number;
    adjustments: number;
    committed: number;
    paid: number;
    reversed: number;
    expired: number;
    available: number;
  };
};

export type LedgerEntry = {
  id: string;
  entryType: string;
  amount: number;
  description: string | null;
  reference: string | null;
  categoryName: string | null;
  createdAt: string;
};

export type CatalogueWorkspace = {
  scope: EscrowScope;
  canManage: boolean;
  categories: FundingCategory[];
  funders: { id: string; name: string }[];
};

export type FundingWorkspace = {
  scope: EscrowScope;
  canManage: boolean;
  profiles: FundingProfile[];
  categories: FundingCategory[];
  funders: { id: string; name: string }[];
  universities: { id: string; name: string }[];
  students: { id: string; name: string; studentNumber: string | null }[];
  totals: { students: number; approved: number; paid: number; available: number };
};

const num = (v: unknown) => Number(v ?? 0);

type FundingCategoryRow = Tables<"pay_funding_categories"> & {
  funders: Pick<Tables<"funders">, "name"> | null;
};

const mapCategory = (r: FundingCategoryRow): FundingCategory => ({
  id: r.id,
  code: r.code,
  name: r.name,
  description: r.description ?? null,
  funderId: r.funder_id ?? null,
  funderName: r.funders?.name ?? null,
  eligibleBeneficiaries: r.eligible_beneficiaries ?? [],
  maxAllocation: r.max_allocation == null ? null : num(r.max_allocation),
  paymentFrequency: r.payment_frequency,
  paymentDestination: r.payment_destination,
  requiresApproval: !!r.requires_approval,
  cashWithdrawalAllowed: !!r.cash_withdrawal_allowed,
  merchantRestricted: !!r.merchant_restricted,
  startDate: r.start_date ?? null,
  endDate: r.end_date ?? null,
  documentsRequired: r.documents_required ?? [],
  transfersAllowed: !!r.transfers_allowed,
  sortOrder: r.sort_order ?? 100,
  isActive: !!r.is_active,
});

function available(
  a: Pick<
    Tables<"pay_funding_allocations">,
    | "approved_amount"
    | "adjustments"
    | "paid_amount"
    | "committed_amount"
    | "expired_amount"
    | "reversed_amount"
  >,
) {
  return (
    num(a.approved_amount) +
    num(a.adjustments) -
    num(a.paid_amount) -
    num(a.committed_amount) -
    num(a.expired_amount) +
    num(a.reversed_amount)
  );
}

type FundingAllocationRow = Tables<"pay_funding_allocations"> & {
  pay_funding_categories: Pick<Tables<"pay_funding_categories">, "name" | "code"> | null;
};

type FundingProfileRow = Tables<"pay_student_funding_profiles"> & {
  students: Pick<
    Tables<"students">,
    "first_name" | "last_name" | "student_number" | "id_number"
  > | null;
  funders: Pick<Tables<"funders">, "name"> | null;
  universities: Pick<Tables<"universities">, "name"> | null;
  accommodations: Pick<Tables<"accommodations">, "name"> | null;
  pay_funding_allocations: FundingAllocationRow[];
};

function mapProfile(r: FundingProfileRow): FundingProfile {
  const allocations: AllocationLine[] = (r.pay_funding_allocations ?? []).map((a) => ({
    id: a.id,
    categoryId: a.category_id,
    categoryName: a.pay_funding_categories?.name ?? "Category",
    categoryCode: a.pay_funding_categories?.code ?? "",
    approvedAmount: num(a.approved_amount),
    adjustments: num(a.adjustments),
    committedAmount: num(a.committed_amount),
    paidAmount: num(a.paid_amount),
    reversedAmount: num(a.reversed_amount),
    expiredAmount: num(a.expired_amount),
    availableBalance: available(a),
    paymentFrequency: a.payment_frequency,
    status: a.status,
    notes: a.notes ?? null,
  }));

  const sum = (k: keyof AllocationLine) => allocations.reduce((t, a) => t + (a[k] as number), 0);

  return {
    id: r.id,
    studentId: r.student_id,
    studentName:
      [r.students?.first_name, r.students?.last_name].filter(Boolean).join(" ") || "Student",
    studentNumber: r.students?.student_number ?? null,
    idNumber: r.students?.id_number ?? null,
    funderId: r.funder_id,
    funderName: r.funders?.name ?? null,
    universityId: r.university_id ?? null,
    universityName: r.universities?.name ?? null,
    accommodationId: r.accommodation_id ?? null,
    accommodationName: r.accommodations?.name ?? null,
    academicYear: r.academic_year,
    fundingProgramme: r.funding_programme ?? null,
    qualification: r.qualification ?? null,
    faculty: r.faculty ?? null,
    yearOfStudy: r.year_of_study ?? null,
    residenceStatus: r.residence_status,
    fundingStatus: r.funding_status,
    suspensionReason: r.suspension_reason ?? null,
    fundingStart: r.funding_start ?? null,
    fundingEnd: r.funding_end ?? null,
    notes: r.notes ?? null,
    allocations,
    totals: {
      approved: sum("approvedAmount"),
      adjustments: sum("adjustments"),
      committed: sum("committedAmount"),
      paid: sum("paidAmount"),
      reversed: sum("reversedAmount"),
      expired: sum("expiredAmount"),
      available: sum("availableBalance"),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Funding categories                                                  */
/* ------------------------------------------------------------------ */

export async function loadCatalogue(ctx: Ctx): Promise<CatalogueWorkspace> {
  const scope = await resolveScope(ctx);
  const db = await admin();

  const [cats, funders] = await Promise.all([
    db.from("pay_funding_categories").select("*, funders(name)").order("sort_order").order("name"),
    db.from("funders").select("id, name").order("name"),
  ]);
  if (cats.error) throw new Error(cats.error.message);

  const all: FundingCategory[] = (cats.data ?? []).map(mapCategory);
  const visible: FundingCategory[] = scope.isAdmin
    ? all
    : all.filter((c: FundingCategory) => !c.funderId || scope.funderIds.includes(c.funderId));

  return {
    scope,
    canManage: scope.isAdmin || scope.funderIds.length > 0,
    categories: visible,
    funders: (funders.data ?? []).filter((f) => scope.isAdmin || scope.funderIds.includes(f.id)),
  };
}

export async function saveCategory(ctx: Ctx, input: CategoryInput): Promise<FundingCategory> {
  const scope = await resolveScope(ctx);
  const code = (input.code ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
  const name = (input.name ?? "").trim();
  if (!code) throw new Error("Give the category a short code.");
  if (!name) throw new Error("Give the category a name.");
  const funderId = input.funderId || null;
  if (!scope.isAdmin) {
    if (!funderId || !scope.funderIds.includes(funderId)) {
      throw new Error("You can only manage categories for your own funding programme.");
    }
  }
  if (input.maxAllocation != null && input.maxAllocation < 0)
    throw new Error("The maximum allocation cannot be negative.");
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    throw new Error("The end date must fall after the start date.");
  }

  const row = {
    code,
    name,
    description: (input.description ?? "").trim() || null,
    funder_id: funderId,
    eligible_beneficiaries: input.eligibleBeneficiaries ?? [],
    max_allocation: input.maxAllocation ?? null,
    payment_frequency: input.paymentFrequency,
    payment_destination: input.paymentDestination,
    requires_approval: input.requiresApproval,
    cash_withdrawal_allowed: input.cashWithdrawalAllowed,
    merchant_restricted: input.merchantRestricted,
    start_date: input.startDate || null,
    end_date: input.endDate || null,
    documents_required: input.documentsRequired ?? [],
    transfers_allowed: input.transfersAllowed,
    sort_order: input.sortOrder ?? 100,
    is_active: input.isActive,
  };

  const db = await admin();
  const q = input.id
    ? db
        .from("pay_funding_categories")
        .update(row)
        .eq("id", input.id)
        .select("*, funders(name)")
        .single()
    : db
        .from("pay_funding_categories")
        .insert({ ...row, created_by: ctx.userId })
        .select("*, funders(name)")
        .single();

  const { data, error } = await q;
  if (error) {
    if (String(error.message).includes("pay_funding_categories_code_scope")) {
      throw new Error("A category with that code already exists here.");
    }
    throw new Error(error.message);
  }
  return mapCategory(data);
}

/* ------------------------------------------------------------------ */
/* Student funding profiles                                            */
/* ------------------------------------------------------------------ */

export async function loadFundingWorkspace(
  ctx: Ctx,
  filters: { academicYear?: number | null; funderId?: string | null; universityId?: string | null },
): Promise<FundingWorkspace> {
  const scope = await resolveScope(ctx);
  const db = await admin();

  let q = db
    .from("pay_student_funding_profiles")
    .select(
      "*, students(first_name, last_name, student_number, id_number), funders(name), universities(name), accommodations(name), pay_funding_allocations(*, pay_funding_categories(name, code))",
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (filters.academicYear) q = q.eq("academic_year", filters.academicYear);
  if (filters.funderId) q = q.eq("funder_id", filters.funderId);
  if (filters.universityId) q = q.eq("university_id", filters.universityId);

  if (!scope.isAdmin) {
    const f = [
      ...scope.funderIds.map((id) => `funder_id.eq.${id}`),
      ...scope.universityIds.map((id) => `university_id.eq.${id}`),
    ];
    if (!f.length) {
      return {
        scope,
        canManage: false,
        profiles: [],
        categories: [],
        funders: [],
        universities: [],
        students: [],
        totals: { students: 0, approved: 0, paid: 0, available: 0 },
      };
    }
    q = q.or(f.join(","));
  }

  const [profilesRes, cats, funders, unis, students] = await Promise.all([
    q,
    db
      .from("pay_funding_categories")
      .select("*, funders(name)")
      .eq("is_active", true)
      .order("sort_order"),
    db.from("funders").select("id, name").order("name"),
    db.from("universities").select("id, name").order("name"),
    db
      .from("students")
      .select("id, first_name, last_name, student_number")
      .order("last_name")
      .limit(1000),
  ]);
  if (profilesRes.error) throw new Error(profilesRes.error.message);

  const profiles: FundingProfile[] = (profilesRes.data ?? []).map(mapProfile);

  return {
    scope,
    canManage: scope.isAdmin || scope.funderIds.length > 0 || scope.universityIds.length > 0,
    profiles,
    categories: ((cats.data ?? []).map(mapCategory) as FundingCategory[]).filter(
      (c: FundingCategory) => scope.isAdmin || !c.funderId || scope.funderIds.includes(c.funderId),
    ),
    funders: (funders.data ?? []).filter((f) => scope.isAdmin || scope.funderIds.includes(f.id)),
    universities: (unis.data ?? []).filter(
      (u) => scope.isAdmin || scope.universityIds.includes(u.id) || scope.funderIds.length > 0,
    ),
    students: (students.data ?? []).map((s) => ({
      id: s.id,
      name: [s.first_name, s.last_name].filter(Boolean).join(" ") || "Student",
      studentNumber: s.student_number ?? null,
    })),
    totals: {
      students: profiles.length,
      approved: profiles.reduce((t, p) => t + p.totals.approved + p.totals.adjustments, 0),
      paid: profiles.reduce((t, p) => t + p.totals.paid, 0),
      available: profiles.reduce((t, p) => t + p.totals.available, 0),
    },
  };
}

function assertProfileAccess(
  scope: EscrowScope,
  row: { funder_id: string; university_id: string | null },
) {
  if (scope.isAdmin) return;
  const mine =
    scope.funderIds.includes(row.funder_id) ||
    (row.university_id ? scope.universityIds.includes(row.university_id) : false);
  if (!mine) throw new Error("That student's funding is not available to you.");
}

export type ProfileInput = {
  id?: string | null;
  studentId: string;
  funderId: string;
  universityId?: string | null;
  accommodationId?: string | null;
  academicYear: number;
  fundingProgramme?: string | null;
  qualification?: string | null;
  faculty?: string | null;
  yearOfStudy?: number | null;
  residenceStatus: string;
  fundingStatus: string;
  fundingStart?: string | null;
  fundingEnd?: string | null;
  notes?: string | null;
};

export async function saveProfile(ctx: Ctx, input: ProfileInput): Promise<string> {
  const scope = await resolveScope(ctx);
  assertProfileAccess(scope, {
    funder_id: input.funderId,
    university_id: input.universityId ?? null,
  });
  if (!input.studentId) throw new Error("Choose the student.");
  if (!input.funderId) throw new Error("Choose the funder.");
  if (!input.academicYear) throw new Error("Enter the funding year.");

  const row = {
    student_id: input.studentId,
    funder_id: input.funderId,
    university_id: input.universityId || null,
    accommodation_id: input.accommodationId || null,
    academic_year: input.academicYear,
    funding_programme: (input.fundingProgramme ?? "").trim() || null,
    qualification: (input.qualification ?? "").trim() || null,
    faculty: (input.faculty ?? "").trim() || null,
    year_of_study: input.yearOfStudy ?? null,
    residence_status: input.residenceStatus,
    funding_status: input.fundingStatus,
    funding_start: input.fundingStart || null,
    funding_end: input.fundingEnd || null,
    notes: (input.notes ?? "").trim() || null,
  };

  const db = await admin();
  const q = input.id
    ? db.from("pay_student_funding_profiles").update(row).eq("id", input.id).select("id").single()
    : db
        .from("pay_student_funding_profiles")
        .insert({ ...row, created_by: ctx.userId })
        .select("id")
        .single();

  const { data, error } = await q;
  if (error) {
    if (String(error.code) === "23505")
      throw new Error("That student already has a funding profile with this funder for the year.");
    throw new Error(error.message);
  }
  return data.id as string;
}

async function readProfile(db: SupabaseClient<Database>, profileId: string) {
  const { data, error } = await db
    .from("pay_student_funding_profiles")
    .select("id, funder_id, university_id, funding_status")
    .eq("id", profileId)
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function saveAllocation(
  ctx: Ctx,
  input: {
    profileId: string;
    categoryId: string;
    approvedAmount: number;
    paymentFrequency: string;
    notes?: string | null;
  },
): Promise<void> {
  const scope = await resolveScope(ctx);
  const db = await admin();
  const profile = await readProfile(db, input.profileId);
  assertProfileAccess(scope, profile);

  if (!(input.approvedAmount >= 0)) throw new Error("The approved amount cannot be negative.");

  const { data: cat, error: catErr } = await db
    .from("pay_funding_categories")
    .select("*")
    .eq("id", input.categoryId)
    .single();
  if (catErr) throw new Error(catErr.message);
  if (!cat.is_active) throw new Error("That funding category is no longer active.");
  if (cat.max_allocation != null && input.approvedAmount > num(cat.max_allocation)) {
    throw new Error(
      `${cat.name} is capped at R${num(cat.max_allocation).toLocaleString("en-ZA")} per student.`,
    );
  }

  const { data: existing } = await db
    .from("pay_funding_allocations")
    .select("*")
    .eq("profile_id", input.profileId)
    .eq("category_id", input.categoryId)
    .maybeSingle();

  if (existing) {
    const delta = input.approvedAmount - num(existing.approved_amount);
    if (input.approvedAmount < num(existing.paid_amount) + num(existing.committed_amount)) {
      throw new Error("The approved amount cannot fall below what is already committed or paid.");
    }
    const { error } = await db
      .from("pay_funding_allocations")
      .update({
        approved_amount: input.approvedAmount,
        payment_frequency: input.paymentFrequency,
        notes: (input.notes ?? "").trim() || null,
      })
      .eq("id", existing.id);
    if (error) throw new Error(error.message);
    if (delta !== 0) {
      await db.from("pay_student_ledger_entries").insert({
        profile_id: input.profileId,
        allocation_id: existing.id,
        entry_type: "adjustment",
        amount: delta,
        description: `${cat.name} allocation ${delta > 0 ? "increased" : "reduced"}`,
        created_by: ctx.userId,
      });
    }
    return;
  }

  const { data: created, error } = await db
    .from("pay_funding_allocations")
    .insert({
      profile_id: input.profileId,
      category_id: input.categoryId,
      approved_amount: input.approvedAmount,
      payment_frequency: input.paymentFrequency,
      notes: (input.notes ?? "").trim() || null,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await db.from("pay_student_ledger_entries").insert({
    profile_id: input.profileId,
    allocation_id: created.id,
    entry_type: "allocation",
    amount: input.approvedAmount,
    description: `${cat.name} funding approved`,
    created_by: ctx.userId,
  });
}

export async function setProfileStatus(
  ctx: Ctx,
  input: { profileId: string; status: string; reason?: string | null },
): Promise<void> {
  const scope = await resolveScope(ctx);
  const db = await admin();
  const profile = await readProfile(db, input.profileId);
  assertProfileAccess(scope, profile);

  const suspending = input.status === "suspended";
  if (suspending && !(input.reason ?? "").trim())
    throw new Error("Give a reason for the suspension.");

  const { error } = await db
    .from("pay_student_funding_profiles")
    .update({ funding_status: input.status, suspension_reason: suspending ? input.reason : null })
    .eq("id", input.profileId);
  if (error) throw new Error(error.message);

  await db.from("pay_student_ledger_entries").insert({
    profile_id: input.profileId,
    entry_type: suspending ? "suspension" : "reinstatement",
    amount: 0,
    description: suspending
      ? `Funding suspended — ${input.reason}`
      : `Funding status set to ${input.status}`,
    created_by: ctx.userId,
  });
}

/** Moves approved funding from one category to another, with a full audit trail. */
export async function reallocate(
  ctx: Ctx,
  input: {
    profileId: string;
    fromCategoryId: string;
    toCategoryId: string;
    amount: number;
    reason: string;
  },
): Promise<void> {
  const scope = await resolveScope(ctx);
  const db = await admin();
  const profile = await readProfile(db, input.profileId);
  assertProfileAccess(scope, profile);

  if (!(input.amount > 0)) throw new Error("Enter the amount to move.");
  if (!(input.reason ?? "").trim()) throw new Error("Give a reason for the transfer.");
  if (input.fromCategoryId === input.toCategoryId)
    throw new Error("Choose two different categories.");

  const { data: rows, error } = await db
    .from("pay_funding_allocations")
    .select("*, pay_funding_categories(name, transfers_allowed)")
    .eq("profile_id", input.profileId)
    .in("category_id", [input.fromCategoryId, input.toCategoryId]);
  if (error) throw new Error(error.message);

  const from = (rows ?? []).find((r) => r.category_id === input.fromCategoryId);
  const to = (rows ?? []).find((r) => r.category_id === input.toCategoryId);
  if (!from) throw new Error("The student has no funding in the category you are moving from.");
  if (!from.pay_funding_categories?.transfers_allowed) {
    throw new Error(
      `${from.pay_funding_categories?.name ?? "That category"} does not permit transfers to another category.`,
    );
  }
  if (available(from) < input.amount)
    throw new Error("There is not enough unused funding in that category.");

  await db
    .from("pay_funding_allocations")
    .update({ approved_amount: num(from.approved_amount) - input.amount })
    .eq("id", from.id);

  if (to) {
    await db
      .from("pay_funding_allocations")
      .update({ approved_amount: num(to.approved_amount) + input.amount })
      .eq("id", to.id);
  } else {
    await db.from("pay_funding_allocations").insert({
      profile_id: input.profileId,
      category_id: input.toCategoryId,
      approved_amount: input.amount,
      created_by: ctx.userId,
    });
  }

  await db.from("pay_student_ledger_entries").insert([
    {
      profile_id: input.profileId,
      allocation_id: from.id,
      entry_type: "reallocation_out",
      amount: -input.amount,
      description: input.reason,
      created_by: ctx.userId,
    },
    {
      profile_id: input.profileId,
      allocation_id: to?.id ?? null,
      entry_type: "reallocation_in",
      amount: input.amount,
      description: input.reason,
      created_by: ctx.userId,
    },
  ]);
}

export async function loadStudentLedger(ctx: Ctx, profileId: string): Promise<LedgerEntry[]> {
  const scope = await resolveScope(ctx);
  const db = await admin();
  const profile = await readProfile(db, profileId);
  assertProfileAccess(scope, profile);

  const { data, error } = await db
    .from("pay_student_ledger_entries")
    .select("*, pay_funding_allocations(pay_funding_categories(name))")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);

  return (data ?? []).map((r) => ({
    id: r.id,
    entryType: r.entry_type,
    amount: num(r.amount),
    description: r.description ?? null,
    reference: r.reference ?? null,
    categoryName: r.pay_funding_allocations?.pay_funding_categories?.name ?? null,
    createdAt: r.created_at,
  }));
}

/* ------------------------------------------------------------------ */
/* Student's own view                                                  */
/* ------------------------------------------------------------------ */

export type MyFunding = {
  linked: boolean;
  profiles: FundingProfile[];
  ledger: LedgerEntry[];
  totals: { approved: number; paid: number; committed: number; available: number };
};

/**
 * Everything the signed-in student may see about their own funding: the
 * funding profile per funder and year, the approved amount per category and
 * the ledger of every change. Never widened by role — it is keyed on the
 * student records that belong to this account.
 */
export async function loadMyFunding(ctx: Ctx): Promise<MyFunding> {
  const db = await admin();
  const { data: mine } = await db.from("students").select("id").eq("user_id", ctx.userId).limit(20);
  const ids = (mine ?? []).map((s) => s.id);
  if (ids.length === 0) {
    return {
      linked: false,
      profiles: [],
      ledger: [],
      totals: { approved: 0, paid: 0, committed: 0, available: 0 },
    };
  }

  const { data, error } = await db
    .from("pay_student_funding_profiles")
    .select(
      "*, students(first_name, last_name, student_number, id_number), funders(name), universities(name), accommodations(name), pay_funding_allocations(*, pay_funding_categories(name, code))",
    )
    .in("student_id", ids)
    .order("academic_year", { ascending: false });
  if (error) throw new Error(error.message);

  const profiles: FundingProfile[] = (data ?? []).map(mapProfile);

  let ledger: LedgerEntry[] = [];
  if (profiles.length) {
    const { data: entries } = await db
      .from("pay_student_ledger_entries")
      .select("*, pay_funding_allocations(pay_funding_categories(name))")
      .in(
        "profile_id",
        profiles.map((p: FundingProfile) => p.id),
      )
      .order("created_at", { ascending: false })
      .limit(200);
    ledger = (entries ?? []).map((r) => ({
      id: r.id,
      entryType: r.entry_type,
      amount: num(r.amount),
      description: r.description ?? null,
      reference: r.reference ?? null,
      categoryName: r.pay_funding_allocations?.pay_funding_categories?.name ?? null,
      createdAt: r.created_at,
    }));
  }

  return {
    linked: true,
    profiles,
    ledger,
    totals: {
      approved: profiles.reduce(
        (t: number, p: FundingProfile) => t + p.totals.approved + p.totals.adjustments,
        0,
      ),
      paid: profiles.reduce((t: number, p: FundingProfile) => t + p.totals.paid, 0),
      committed: profiles.reduce((t: number, p: FundingProfile) => t + p.totals.committed, 0),
      available: profiles.reduce((t: number, p: FundingProfile) => t + p.totals.available, 0),
    },
  };
}
