/**
 * Grow-Link Pay — single student funding load and funded-list housekeeping.
 *
 * Two jobs the monthly bulk upload cannot do:
 *  1. Load one newly funded student, category by category, mid-month.
 *  2. Suspend, reinstate or remove a student who should not be on the funded
 *     list — for example a withdrawal, or a row loaded against the wrong funder.
 *
 * Removal is deliberately conservative: anything already paid or committed is
 * kept and the student is suspended instead, so money that moved stays traceable.
 */
import { assertPayUploadAccess } from "@/lib/pay-bulk-upload.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export type LoadOptions = {
  universities: { id: string; name: string }[];
  funders: { id: string; name: string }[];
};

export type FundedProfileRow = {
  profileId: string;
  studentId: string;
  name: string;
  studentNumber: string | null;
  idNumber: string | null;
  email: string | null;
  mobile: string | null;
  programmeCode: string | null;
  qualification: string | null;
  yearOfStudy: number | null;
  bankName: string | null;
  accountHolder: string | null;
  accountLast4: string | null;
  bankStatus: string;
  portalLinked: boolean;
  loadState: "funded" | "no_allowances" | "suspended";
  funderName: string | null;
  universityId: string | null;
  universityName: string | null;
  academicYear: number;
  residenceStatus: string;
  fundingStatus: string;
  suspensionReason: string | null;
  categories: { name: string; approved: number; paid: number; committed: number }[];
  approved: number;
  paid: number;
  committed: number;
  canRemove: boolean;
};

type StudentBankRow = {
  student_id: string;
  bank_name: string | null;
  account_holder: string | null;
  account_number_last4: string | null;
  status: string;
  created_at: string;
};

export async function loadStudentLoadOptions(ctx: Ctx): Promise<LoadOptions> {
  await assertPayUploadAccess(ctx);
  const db = await admin();
  const [u, f] = await Promise.all([
    db.from("universities").select("id, name").order("name"),
    db.from("funders").select("id, name").order("name"),
  ]);
  return {
    universities: (u.data ?? []).map((r) => ({ id: r.id, name: r.name })),
    funders: (f.data ?? []).map((r) => ({ id: r.id, name: r.name })),
  };
}

export async function loadFundedProfiles(
  ctx: Ctx,
  filters: { universityId?: string | null; funderId?: string | null; academicYear?: number | null },
): Promise<FundedProfileRow[]> {
  await assertPayUploadAccess(ctx);
  const db = await admin();

  let q = db
    .from("pay_student_funding_profiles")
    .select(
      "id, student_id, funder_id, university_id, academic_year, residence_status, funding_status, suspension_reason, funding_programme, qualification, year_of_study, students(first_name, last_name, student_number, id_number, email, phone, user_id, course, year_of_study), funders(name), universities(name)",
    )
    .order("created_at", { ascending: false })
    .limit(2000);
  if (filters.universityId) q = q.eq("university_id", filters.universityId);
  if (filters.funderId) q = q.eq("funder_id", filters.funderId);
  if (filters.academicYear) q = q.eq("academic_year", filters.academicYear);

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const profiles = data ?? [];
  const ids = profiles.map((p) => p.id);
  const studentIds = [...new Set(profiles.map((p) => p.student_id).filter(Boolean))] as string[];
  const banks = new Map<string, StudentBankRow>();
  if (studentIds.length) {
    const { data: bankRows } = await db
      .from("pay_student_bank_accounts")
      .select("student_id, bank_name, account_holder, account_number_last4, status, created_at")
      .in("student_id", studentIds)
      .order("created_at", { ascending: false });
    for (const b of bankRows ?? []) if (!banks.has(b.student_id)) banks.set(b.student_id, b);
  }
  const byProfile = new Map<string, FundedProfileRow["categories"]>();

  if (ids.length) {
    const { data: allocs } = await db
      .from("pay_funding_allocations")
      .select(
        "profile_id, approved_amount, paid_amount, committed_amount, pay_funding_categories(name)",
      )
      .in("profile_id", ids);
    for (const a of allocs ?? []) {
      const list = byProfile.get(a.profile_id) ?? [];
      list.push({
        name: a.pay_funding_categories?.name ?? "Funding",
        approved: num(a.approved_amount),
        paid: num(a.paid_amount),
        committed: num(a.committed_amount),
      });
      byProfile.set(a.profile_id, list);
    }
  }

  return profiles.map((p) => {
    const categories = byProfile.get(p.id) ?? [];
    const paid = categories.reduce((t, c) => t + c.paid, 0);
    const committed = categories.reduce((t, c) => t + c.committed, 0);
    const bank = banks.get(p.student_id) ?? null;
    const approved = categories.reduce((t, c) => t + c.approved, 0);
    return {
      profileId: p.id,
      studentId: p.student_id,
      name: [p.students?.first_name, p.students?.last_name].filter(Boolean).join(" ") || "Student",
      studentNumber: p.students?.student_number ?? null,
      idNumber: p.students?.id_number ?? null,
      email: p.students?.email ?? null,
      mobile: p.students?.phone ?? null,
      programmeCode: p.funding_programme ?? null,
      qualification: p.qualification ?? p.students?.course ?? null,
      yearOfStudy: p.year_of_study ?? p.students?.year_of_study ?? null,
      bankName: bank?.bank_name ?? null,
      accountHolder: bank?.account_holder ?? null,
      accountLast4: bank?.account_number_last4 ?? null,
      bankStatus: bank?.status ?? "missing",
      portalLinked: Boolean(p.students?.user_id),
      loadState:
        p.funding_status === "suspended"
          ? ("suspended" as const)
          : approved > 0
            ? ("funded" as const)
            : ("no_allowances" as const),
      funderName: p.funders?.name ?? null,
      universityId: p.university_id ?? null,
      universityName: p.universities?.name ?? null,
      academicYear: p.academic_year,
      residenceStatus: p.residence_status,
      fundingStatus: p.funding_status,
      suspensionReason: p.suspension_reason ?? null,
      categories,
      approved,
      paid,
      committed,
      canRemove: paid <= 0 && committed <= 0,
    };
  });
}

/** Stop future payments without losing the record or anything already paid. */
export async function suspendFundedStudent(
  ctx: Ctx,
  input: { profileId: string; reason: string },
): Promise<{ ok: true }> {
  await assertPayUploadAccess(ctx);
  const reason = (input.reason ?? "").trim();
  if (!reason) throw new Error("Say why this student is being suspended.");

  const db = await admin();
  const { error } = await db
    .from("pay_student_funding_profiles")
    .update({
      funding_status: "suspended",
      suspension_reason: reason,
      suspended_at: new Date().toISOString(),
      suspended_by: ctx.userId,
    })
    .eq("id", input.profileId);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function reinstateFundedStudent(
  ctx: Ctx,
  input: { profileId: string },
): Promise<{ ok: true }> {
  await assertPayUploadAccess(ctx);
  const db = await admin();
  const { error } = await db
    .from("pay_student_funding_profiles")
    .update({
      funding_status: "active",
      suspension_reason: null,
      suspended_at: null,
      suspended_by: null,
    })
    .eq("id", input.profileId);
  if (error) throw new Error(error.message);
  return { ok: true };
}

/**
 * Take a student off the funded list entirely. Only allowed while nothing has
 * been paid or committed; otherwise the caller is told to suspend instead.
 */
export async function removeFundedStudent(
  ctx: Ctx,
  input: { profileId: string; reason: string },
): Promise<{ ok: true; removedAllocations: number }> {
  await assertPayUploadAccess(ctx);
  const reason = (input.reason ?? "").trim();
  if (!reason) throw new Error("Say why this student is being removed from the funded list.");

  const db = await admin();
  const { data: allocs, error: readErr } = await db
    .from("pay_funding_allocations")
    .select("id, paid_amount, committed_amount")
    .eq("profile_id", input.profileId);
  if (readErr) throw new Error(readErr.message);

  const touched = (allocs ?? []).some((a) => num(a.paid_amount) > 0 || num(a.committed_amount) > 0);
  if (touched)
    throw new Error(
      "This student already has money paid or committed, so the record cannot be removed. Suspend the funding instead.",
    );

  const ids = (allocs ?? []).map((a) => a.id);
  if (ids.length) {
    await db.from("pay_student_ledger_entries").delete().in("allocation_id", ids);
    const { error } = await db.from("pay_funding_allocations").delete().in("id", ids);
    if (error) throw new Error(error.message);
  }
  await db.from("pay_student_ledger_entries").delete().eq("profile_id", input.profileId);

  const { error: delErr } = await db
    .from("pay_student_funding_profiles")
    .delete()
    .eq("id", input.profileId);
  if (delErr) throw new Error(delErr.message);

  return { ok: true, removedAllocations: ids.length };
}

/**
 * Link uploaded students to their portal sign-ins.
 *
 * Uploaded rows carry an email address; a student can only see "My funding"
 * once that row points at the account they sign in with. This matches on email
 * and fills in the link, leaving anything ambiguous untouched.
 */
export async function linkFundedStudentsToPortal(
  ctx: Ctx,
  filters: {
    universityId?: string | null;
    funderId?: string | null;
    academicYear?: number | null;
  } = {},
): Promise<{ linked: number; alreadyLinked: number; noAccount: number; noEmail: number }> {
  await assertPayUploadAccess(ctx);
  const db = await admin();

  let q = db
    .from("pay_student_funding_profiles")
    .select("student_id, students(id, email, user_id)")
    .limit(2000);
  if (filters.universityId) q = q.eq("university_id", filters.universityId);
  if (filters.funderId) q = q.eq("funder_id", filters.funderId);
  if (filters.academicYear) q = q.eq("academic_year", filters.academicYear);

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const seen = new Set<string>();
  const pending: { id: string; email: string }[] = [];
  let alreadyLinked = 0;
  let noEmail = 0;

  for (const row of data ?? []) {
    const student = row.students;
    if (!student?.id || seen.has(student.id)) continue;
    seen.add(student.id);
    if (student.user_id) {
      alreadyLinked++;
      continue;
    }
    const email = (student.email ?? "").trim().toLowerCase();
    if (!email) {
      noEmail++;
      continue;
    }
    pending.push({ id: student.id, email });
  }

  if (pending.length === 0) return { linked: 0, alreadyLinked, noAccount: 0, noEmail };

  const { data: accounts } = await db
    .from("profiles")
    .select("id, email")
    .in("email", [...new Set(pending.map((p) => p.email))]);

  const accountByEmail = new Map<string, string>();
  for (const a of accounts ?? []) {
    const email = (a.email ?? "").trim().toLowerCase();
    if (email && !accountByEmail.has(email)) accountByEmail.set(email, a.id);
  }

  let linked = 0;
  let noAccount = 0;
  for (const p of pending) {
    const userId = accountByEmail.get(p.email);
    if (!userId) {
      noAccount++;
      continue;
    }
    const { error: updateError } = await db
      .from("students")
      .update({ user_id: userId })
      .eq("id", p.id);
    if (!updateError) linked++;
  }

  return { linked, alreadyLinked, noAccount, noEmail };
}
