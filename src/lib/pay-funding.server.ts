/**
 * Grow-Link Pay — links funders and bursaries to student room allocations.
 *
 * A funder sets one allowance rule per academic year and category. Once locked
 * only the funder itself (or a Grow-Link super admin) may change it, which is
 * what stops two people loading the same allowance twice.
 *
 * Students with an active room allocation are picked up automatically: their
 * accommodation amount comes from the lease rate (capped by the funder rule),
 * and their other allowances come from the funder rules or the per-student
 * bursary split. Students who are not in a residence apply for a transport
 * allowance instead, which a reviewer approves before it can be loaded.
 */
import { resolveScope, type EscrowScope } from "@/lib/pay-escrow.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Tables } from "@/integrations/supabase/types";

type Ctx = AuthenticatedSessionContext;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const money = (v: number) => Math.round(v * 100) / 100;

export const ALLOWANCE_CATEGORIES = [
  "accommodation",
  "living_allowance",
  "tuition",
  "books",
  "transport",
  "data",
  "meals",
  "other",
] as const;
export type AllowanceCategory = (typeof ALLOWANCE_CATEGORIES)[number];

export type AllowanceCategoryOption = { code: string; name: string };

/**
 * The categories a funder may set an allowance for: everything configured on the
 * Funding categories page (global ones plus that funder's own), with the built-in
 * Pay categories kept as a fallback so nothing disappears from older rules.
 */
async function allowanceCategoryOptions(
  scope: EscrowScope,
  funderId?: string | null,
): Promise<AllowanceCategoryOption[]> {
  const db = await admin();
  const { data } = await db
    .from("pay_funding_categories")
    .select("code, name, funder_id, is_active, sort_order")
    .eq("is_active", true)
    .order("sort_order")
    .order("name");

  const visible = (data ?? []).filter((c) => {
    if (!c.funder_id) return true;
    if (funderId) return c.funder_id === funderId;
    return scope.isAdmin || scope.funderIds.includes(c.funder_id);
  });

  const byCode = new Map<string, AllowanceCategoryOption>();
  for (const c of visible) {
    const code = String(c.code ?? "").trim();
    if (code) byCode.set(code, { code, name: c.name ?? code.replace(/_/g, " ") });
  }
  for (const code of ALLOWANCE_CATEGORIES) {
    if (!byCode.has(code)) byCode.set(code, { code, name: code.replace(/_/g, " ") });
  }
  return Array.from(byCode.values());
}

export type AllowanceRule = {
  id: string;
  funderId: string;
  funderName: string | null;
  universityId: string | null;
  universityName: string | null;
  academicYear: number;
  category: string;
  appliesTo: string;
  monthlyAmount: number;
  months: number;
  annualCap: number | null;
  notes: string | null;
  locked: boolean;
  lockedAt: string | null;
};

export type StudentAllowanceRow = {
  studentId: string;
  studentName: string;
  studentNumber: string | null;
  universityName: string | null;
  resident: boolean;
  residenceName: string | null;
  roomLabel: string | null;
  monthlyRent: number;
  bursaryId: string | null;
  walletId: string | null;
  lines: { category: string; amount: number; source: string; alreadyLoaded: boolean }[];
  total: number;
};

export type TransportApplication = {
  id: string;
  studentId: string;
  studentName: string;
  funderId: string | null;
  academicYear: number;
  homeAddress: string | null;
  distanceKm: number | null;
  reason: string | null;
  requestedAmount: number | null;
  approvedAmount: number | null;
  status: string;
  decisionReason: string | null;
  createdAt: string;
};

async function assertFunderAccess(ctx: Ctx, scope: EscrowScope, funderId: string) {
  if (scope.isAdmin || scope.funderIds.includes(funderId)) return;
  throw new Error("That funder is not available to you.");
}

/* ------------------------------- Allowance rules ------------------------------ */

export async function loadAllowanceWorkspace(
  ctx: Ctx,
  input: { funderId?: string | null; academicYear?: number | null },
) {
  const db = await admin();
  const scope = await resolveScope(ctx);
  const year = input.academicYear ?? new Date().getFullYear();

  const [fundersRes, unisRes] = await Promise.all([
    scope.isAdmin
      ? db.from("funders").select("id, name").order("name")
      : db
          .from("funders")
          .select("id, name")
          .in(
            "id",
            scope.funderIds.length ? scope.funderIds : ["00000000-0000-0000-0000-000000000000"],
          )
          .order("name"),
    db.from("universities").select("id, name").order("name"),
  ]);
  if (fundersRes.error) throw new Error(fundersRes.error.message);
  if (unisRes.error) throw new Error(unisRes.error.message);

  const funders = (fundersRes.data ?? []) as { id: string; name: string }[];
  const universities = (unisRes.data ?? []) as { id: string; name: string }[];
  const visibleFunderIds = funders.map((f) => f.id);

  let query = db
    .from("funder_allowance_rules")
    .select("*")
    .eq("academic_year", year)
    .order("category");
  if (!scope.isAdmin)
    query = query.in(
      "funder_id",
      visibleFunderIds.length ? visibleFunderIds : ["00000000-0000-0000-0000-000000000000"],
    );
  if (input.funderId) query = query.eq("funder_id", input.funderId);
  const { data: rules, error } = await query;
  if (error) throw new Error(error.message);

  const fName = new Map(funders.map((f) => [f.id, f.name]));
  const uName = new Map(universities.map((u) => [u.id, u.name]));

  const categories = await allowanceCategoryOptions(scope, input.funderId ?? null);

  return {
    scope,
    academicYear: year,
    funders,
    universities,
    categories,
    rules: (rules ?? []).map<AllowanceRule>((r) => ({
      id: r.id,
      funderId: r.funder_id,
      funderName: fName.get(r.funder_id) ?? null,
      universityId: r.university_id,
      universityName: r.university_id ? (uName.get(r.university_id) ?? null) : null,
      academicYear: r.academic_year,
      category: r.category,
      appliesTo: r.applies_to,
      monthlyAmount: num(r.monthly_amount),
      months: Number(r.months ?? 10),
      annualCap: r.annual_cap == null ? null : num(r.annual_cap),
      notes: r.notes,
      locked: !!r.locked,
      lockedAt: r.locked_at,
    })),
  };
}

export async function saveAllowanceRule(
  ctx: Ctx,
  input: {
    id?: string | null;
    funderId: string;
    universityId: string | null;
    academicYear: number;
    category: string;
    appliesTo: "all" | "resident" | "non_resident";
    monthlyAmount: number;
    months: number;
    annualCap: number | null;
    notes: string | null;
  },
) {
  const scope = await resolveScope(ctx);
  await assertFunderAccess(ctx, scope, input.funderId);
  if (input.monthlyAmount < 0) throw new Error("Enter an amount of zero or more.");

  const row = {
    funder_id: input.funderId,
    university_id: input.universityId,
    academic_year: input.academicYear,
    category: input.category,
    applies_to: input.appliesTo,
    monthly_amount: input.monthlyAmount,
    months: input.months,
    annual_cap: input.annualCap,
    notes: input.notes,
    created_by: ctx.userId,
  };

  // Written through the caller's own client so the lock rules apply to them.
  if (input.id) {
    const { error } = await ctx.supabase
      .from("funder_allowance_rules")
      .update(row)
      .eq("id", input.id);
    if (error) throw new Error(error.message);
    return { ok: true, id: input.id };
  }
  const { data, error } = await ctx.supabase
    .from("funder_allowance_rules")
    .insert(row)
    .select("id")
    .single();
  if (error) {
    if (String(error.message).includes("funder_allowance_rules_unique")) {
      throw new Error("This funder already has an allowance for that year, category and group.");
    }
    throw new Error(error.message);
  }
  return { ok: true, id: data.id as string };
}

export async function setAllowanceRuleLock(ctx: Ctx, input: { id: string; locked: boolean }) {
  const { error } = await ctx.supabase
    .from("funder_allowance_rules")
    .update({ locked: input.locked })
    .eq("id", input.id);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function deleteAllowanceRule(ctx: Ctx, id: string) {
  const { error } = await ctx.supabase.from("funder_allowance_rules").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function loadAllowanceRuleHistory(ctx: Ctx, ruleId: string) {
  const { data, error } = await ctx.supabase
    .from("funder_allowance_rule_audit")
    .select("id, action, detail, created_at")
    .eq("rule_id", ruleId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/* --------------------------- Funded student projection --------------------------- */

function pickRule(
  rules: Tables<"funder_allowance_rules">[],
  category: string,
  universityId: string | null,
  resident: boolean,
) {
  const group = resident ? "resident" : "non_resident";
  const matches = rules.filter(
    (r) => r.category === category && (r.applies_to === "all" || r.applies_to === group),
  );
  return (
    matches.find((r) => r.university_id && r.university_id === universityId) ??
    matches.find((r) => !r.university_id) ??
    null
  );
}

export async function previewFundedStudents(
  ctx: Ctx,
  input: { funderId: string; academicYear: number; periodMonth: string },
): Promise<{ rows: StudentAllowanceRow[]; periodMonth: string; locked: boolean }> {
  const db = await admin();
  const scope = await resolveScope(ctx);
  await assertFunderAccess(ctx, scope, input.funderId);

  const [{ data: bursaries }, { data: rules }] = await Promise.all([
    db
      .from("bursaries")
      .select(
        "id, student_id, accommodation_amount, transport_amount, books_amount, living_allowance_amount, total_amount, status",
      )
      .eq("funder_id", input.funderId)
      .eq("academic_year", input.academicYear),
    db
      .from("funder_allowance_rules")
      .select("*")
      .eq("funder_id", input.funderId)
      .eq("academic_year", input.academicYear),
  ]);

  const active = (bursaries ?? []).filter((b) => b.status !== "closed");
  const studentIds = Array.from(new Set(active.map((b) => b.student_id).filter(Boolean)));
  if (!studentIds.length) return { rows: [], periodMonth: input.periodMonth, locked: false };

  const [{ data: students }, { data: allocations }, { data: wallets }, { data: transport }] =
    await Promise.all([
      db
        .from("students")
        .select(
          "id, first_name, last_name, student_number, campus_id, campuses(name, university_id, universities(name))",
        )
        .in("id", studentIds),
      db
        .from("allocations")
        .select(
          "id, student_id, monthly_rate, bed_label, status, rooms(room_number, accommodations(name))",
        )
        .in("student_id", studentIds)
        .eq("status", "active"),
      db.from("pay_wallets").select("id, student_id").in("student_id", studentIds),
      db
        .from("pay_transport_applications")
        .select("student_id, approved_amount, status")
        .in("student_id", studentIds)
        .eq("academic_year", input.academicYear)
        .eq("status", "approved"),
    ]);

  const walletByStudent = new Map((wallets ?? []).map((w) => [w.student_id, w.id]));
  const walletIds = (wallets ?? []).map((w) => w.id);
  const { data: existing } = walletIds.length
    ? await db
        .from("pay_allocations")
        .select("wallet_id, category, period_month")
        .in("wallet_id", walletIds)
        .eq("period_month", input.periodMonth)
    : { data: [] };
  const loadedKey = new Set((existing ?? []).map((r) => `${r.wallet_id}:${r.category}`));

  const allocByStudent = new Map((allocations ?? []).map((a) => [a.student_id, a]));
  const transportByStudent = new Map(
    (transport ?? []).map((t) => [t.student_id, num(t.approved_amount)]),
  );
  const bursaryByStudent = new Map(active.map((b) => [b.student_id, b]));
  const ruleRows = rules ?? [];

  // Categories come from the Funding categories setup, plus anything a rule already uses.
  const options = await allowanceCategoryOptions(scope, input.funderId);
  const otherCategories = Array.from(
    new Set([...options.map((o) => o.code), ...ruleRows.map((r) => String(r.category))]),
  ).filter((c) => c !== "accommodation" && c !== "transport");

  const rows: StudentAllowanceRow[] = (students ?? []).map((s) => {
    const alloc = allocByStudent.get(s.id);
    const resident = !!alloc;
    const universityId = s.campuses?.university_id ?? null;
    const bursary = bursaryByStudent.get(s.id);
    const walletId = walletByStudent.get(s.id) ?? null;
    const lines: StudentAllowanceRow["lines"] = [];

    const push = (category: string, amount: number, source: string) => {
      if (!(amount > 0)) return;
      lines.push({
        category,
        amount: money(amount),
        source,
        alreadyLoaded: !!walletId && loadedKey.has(`${walletId}:${category}`),
      });
    };

    // Accommodation follows the signed lease, capped by the funder's rule.
    if (resident) {
      const rent = num(alloc.monthly_rate);
      const rule = pickRule(ruleRows, "accommodation", universityId, true);
      const cap = rule ? num(rule.monthly_amount) : 0;
      const amount = cap > 0 ? Math.min(rent, cap) : rent;
      push(
        "accommodation",
        amount,
        cap > 0 && rent > cap ? "Lease rate capped by funder rule" : "Lease rate",
      );
    }

    // Transport only for students who are not in a funded residence.
    if (!resident) {
      const approved = transportByStudent.get(s.id) ?? 0;
      const rule = pickRule(ruleRows, "transport", universityId, false);
      const amount = approved > 0 ? approved : 0;
      if (amount > 0) push("transport", amount, "Approved transport application");
      else if (rule && num(rule.monthly_amount) > 0) {
        lines.push({
          category: "transport",
          amount: 0,
          source: "Awaiting transport application",
          alreadyLoaded: false,
        });
      }
    }

    const bursarySplit: Record<string, number> = {
      living_allowance: num(bursary?.living_allowance_amount),
      books: num(bursary?.books_amount),
    };

    for (const category of otherCategories) {
      const rule = pickRule(ruleRows, category, universityId, resident);
      if (rule && num(rule.monthly_amount) > 0) {
        push(category, num(rule.monthly_amount), "Funder allowance rule");
        continue;
      }
      const annual = bursarySplit[category] ?? 0;
      if (annual > 0) push(category, annual / 10, "Bursary split over 10 months");
    }

    return {
      studentId: s.id,
      studentName: `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim(),
      studentNumber: s.student_number ?? null,
      universityName: s.campuses?.universities?.name ?? null,
      resident,
      residenceName: alloc?.rooms?.accommodations?.name ?? null,
      roomLabel: alloc
        ? `${alloc.rooms?.room_number ?? ""}${alloc.bed_label ? ` ${alloc.bed_label}` : ""}`.trim()
        : null,
      monthlyRent: alloc ? num(alloc.monthly_rate) : 0,
      bursaryId: bursary?.id ?? null,
      walletId,
      lines,
      total: money(lines.reduce((t, l) => t + l.amount, 0)),
    };
  });

  rows.sort((a, b) => a.studentName.localeCompare(b.studentName));
  const locked = ruleRows.some((r) => r.locked);
  return { rows, periodMonth: input.periodMonth, locked };
}

/** Create wallets where needed and load the projected allowances for the month. */
export async function loadFundedAllowances(
  ctx: Ctx,
  input: { funderId: string; academicYear: number; periodMonth: string; studentIds: string[] },
) {
  const db = await admin();
  const scope = await resolveScope(ctx);
  await assertFunderAccess(ctx, scope, input.funderId);

  const preview = await previewFundedStudents(ctx, input);
  const chosen = input.studentIds.length
    ? preview.rows.filter((r) => input.studentIds.includes(r.studentId))
    : preview.rows;

  let created = 0;
  let skipped = 0;
  let total = 0;

  for (const row of chosen) {
    let walletId = row.walletId;
    if (!walletId) {
      const { data, error } = await db
        .from("pay_wallets")
        .insert({ student_id: row.studentId })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      walletId = data.id;
    }
    for (const line of row.lines) {
      if (line.alreadyLoaded || !(line.amount > 0)) {
        skipped += 1;
        continue;
      }
      const { error } = await db.from("pay_allocations").insert({
        wallet_id: walletId,
        bursary_id: row.bursaryId,
        category: line.category,
        period_month: input.periodMonth,
        amount: line.amount,
        notes: line.source,
        created_by: ctx.userId,
        status: "available",
      });
      if (error) throw new Error(error.message);
      created += 1;
      total += line.amount;
    }
  }

  return { created, skipped, total: money(total), students: chosen.length };
}

/* ------------------------------ Transport allowance ------------------------------ */

export async function listTransportApplications(
  ctx: Ctx,
  input: { funderId?: string | null; status?: string | null },
): Promise<TransportApplication[]> {
  const db = await admin();
  const scope = await resolveScope(ctx);

  let q = db
    .from("pay_transport_applications")
    .select("*, students(first_name, last_name)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (input.funderId) q = q.eq("funder_id", input.funderId);
  if (input.status && input.status !== "all") q = q.eq("status", input.status);
  if (!scope.isAdmin) {
    if (!scope.funderIds.length) return [];
    q = q.in("funder_id", scope.funderIds);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);

  return (data ?? []).map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: `${r.students?.first_name ?? ""} ${r.students?.last_name ?? ""}`.trim(),
    funderId: r.funder_id,
    academicYear: r.academic_year,
    homeAddress: r.home_address,
    distanceKm: r.distance_km == null ? null : num(r.distance_km),
    reason: r.reason,
    requestedAmount: r.requested_amount == null ? null : num(r.requested_amount),
    approvedAmount: r.approved_amount == null ? null : num(r.approved_amount),
    status: r.status,
    decisionReason: r.decision_reason,
    createdAt: r.created_at,
  }));
}

/** Student-side: apply for a transport allowance (only when not in a residence). */
export async function applyForTransport(
  ctx: Ctx,
  input: {
    academicYear: number;
    homeAddress: string;
    distanceKm: number | null;
    reason: string;
    requestedAmount: number | null;
  },
) {
  const { data: student, error: sErr } = await ctx.supabase
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (sErr) throw new Error(sErr.message);
  if (!student) throw new Error("No student record is linked to this account yet.");

  const db = await admin();
  const { data: alloc } = await db
    .from("allocations")
    .select("id")
    .eq("student_id", student.id)
    .eq("status", "active")
    .limit(1);
  if ((alloc ?? []).length) {
    throw new Error("You already have a funded room, so a transport allowance does not apply.");
  }

  const { data: open } = await db
    .from("pay_transport_applications")
    .select("id")
    .eq("student_id", student.id)
    .eq("academic_year", input.academicYear)
    .in("status", ["submitted", "under_review", "approved"])
    .limit(1);
  if ((open ?? []).length)
    throw new Error("You already have a transport application for this year.");

  const { data: bursary } = await db
    .from("bursaries")
    .select("funder_id")
    .eq("student_id", student.id)
    .eq("academic_year", input.academicYear)
    .maybeSingle();

  const { error } = await ctx.supabase.from("pay_transport_applications").insert({
    student_id: student.id,
    funder_id: bursary?.funder_id ?? null,
    academic_year: input.academicYear,
    home_address: input.homeAddress,
    distance_km: input.distanceKm,
    reason: input.reason,
    requested_amount: input.requestedAmount,
  });
  if (error) throw new Error(error.message);
  return { ok: true };
}

export async function myTransportApplications(ctx: Ctx) {
  const { data: student } = await ctx.supabase
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!student) return { resident: false, applications: [] };

  const db = await admin();
  const [{ data: alloc }, { data: apps }] = await Promise.all([
    db
      .from("allocations")
      .select("id")
      .eq("student_id", student.id)
      .eq("status", "active")
      .limit(1),
    db
      .from("pay_transport_applications")
      .select(
        "id, academic_year, status, requested_amount, approved_amount, decision_reason, created_at",
      )
      .eq("student_id", student.id)
      .order("created_at", { ascending: false }),
  ]);

  return {
    resident: (alloc ?? []).length > 0,
    applications: (apps ?? []).map((a) => ({
      id: a.id,
      academicYear: a.academic_year,
      status: a.status,
      requestedAmount: a.requested_amount == null ? null : num(a.requested_amount),
      approvedAmount: a.approved_amount == null ? null : num(a.approved_amount),
      decisionReason: a.decision_reason,
      createdAt: a.created_at,
    })),
  };
}

export async function decideTransportApplication(
  ctx: Ctx,
  input: {
    id: string;
    decision: "approve" | "reject";
    amount: number | null;
    reason: string | null;
  },
) {
  const scope = await resolveScope(ctx);
  const db = await admin();
  const { data: app, error } = await db
    .from("pay_transport_applications")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!app) throw new Error("Transport application not found.");
  if (!scope.isAdmin && !(app.funder_id && scope.funderIds.includes(app.funder_id))) {
    throw new Error("That application is not available to you.");
  }
  if (input.decision === "approve" && !(Number(input.amount) > 0)) {
    throw new Error("Enter the monthly transport amount you are approving.");
  }

  const { error: uErr } = await db
    .from("pay_transport_applications")
    .update({
      status: input.decision === "approve" ? "approved" : "rejected",
      approved_amount: input.decision === "approve" ? input.amount : null,
      decision_reason: input.reason,
      decided_by: ctx.userId,
      decided_at: new Date().toISOString(),
    })
    .eq("id", input.id);
  if (uErr) throw new Error(uErr.message);

  const { data: student } = await db
    .from("students")
    .select("user_id")
    .eq("id", app.student_id)
    .maybeSingle();
  if (student?.user_id) {
    await db.from("notifications").insert({
      user_id: student.user_id,
      title:
        input.decision === "approve"
          ? "Transport allowance approved"
          : "Transport allowance not approved",
      body:
        input.decision === "approve"
          ? `R${Number(input.amount).toFixed(2)} a month has been approved for transport.`
          : (input.reason ?? "Your transport allowance application was not approved."),
      category: "payment",
      event_type: "pay_transport_decision",
      link: "/portal/pay",
    });
  }
  return { ok: true };
}
