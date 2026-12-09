/**
 * Grow-Link Pay — escrow reconciliation.
 *
 * Matches escrow account movements (ledger entries and released Grow-Link Pay
 * authorizations) against student disbursements, then reports the differences
 * two ways: rolled up per institution (funder / residence escrow account) and
 * per student.
 */
import { assertAnyRole } from "@/lib/authz";
import type { AppRole } from "@/lib/rbac";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

/** Roles allowed to read the reconciliation report. */
export const RECON_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];

export type ReconIssue =
  | "matched"
  | "no_escrow_movement"
  | "amount_mismatch"
  | "escrow_not_approved"
  | "no_escrow_account"
  | "orphan_movement";

export type ReconLine = {
  id: string;
  kind: "disbursement" | "movement";
  studentId: string | null;
  studentName: string;
  studentNumber: string | null;
  funderId: string | null;
  funderName: string;
  accommodationId: string | null;
  accommodationName: string | null;
  escrowAccountId: string | null;
  escrowAccountName: string | null;
  escrowStatus: string | null;
  category: string;
  date: string | null;
  disbursedAmount: number;
  escrowAmount: number;
  variance: number;
  issue: ReconIssue;
  detail: string;
  reference: string | null;
};

export type ReconGroup = {
  key: string;
  label: string;
  sublabel: string | null;
  disbursedTotal: number;
  escrowTotal: number;
  variance: number;
  lines: number;
  issues: number;
};

export type ReconReport = {
  generatedAt: string;
  totals: {
    disbursed: number;
    escrowMovements: number;
    variance: number;
    lines: number;
    issues: number;
    unmatched: number;
  };
  lines: ReconLine[];
  byInstitution: ReconGroup[];
  byStudent: ReconGroup[];
};

const num = (v: unknown) => Number(v ?? 0) || 0;
const money = (v: number) => Math.round(v * 100) / 100;

const ISSUE_TEXT: Record<ReconIssue, string> = {
  matched: "Disbursement matched to an escrow movement of the same value.",
  no_escrow_movement: "Disbursement marked paid but no matching escrow movement was recorded.",
  amount_mismatch: "Escrow movement value differs from the disbursement value.",
  escrow_not_approved: "Covering escrow account is not approved by an escrow agent.",
  no_escrow_account: "No escrow account covers this residence or funder.",
  orphan_movement: "Escrow movement has no matching student disbursement.",
};

export async function loadEscrowReconciliation(
  ctx: Ctx,
  input: { from?: string | null; to?: string | null } = {},
): Promise<ReconReport> {
  await assertAnyRole(
    ctx.supabase,
    ctx.userId,
    RECON_ROLES,
    "Only the bursary finance office can view escrow reconciliation.",
    "escrow reconciliation",
  );
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin;

  const from = input.from || null;
  const to = input.to || null;

  let dq = db
    .from("disbursements")
    .select(
      "id, bursary_id, student_id, category, amount, status, scheduled_for, paid_at, reference",
    )
    .eq("status", "paid");
  if (from) dq = dq.gte("scheduled_for", from);
  if (to) dq = dq.lte("scheduled_for", to);

  let lq = db
    .from("ledger_transactions")
    .select(
      "id, txn_date, amount, direction, source, description, funder_id, student_id, accommodation_id, disbursement_id, reference",
    );
  if (from) lq = lq.gte("txn_date", from);
  if (to) lq = lq.lte("txn_date", to);

  const [disb, ledger, bursaries, escrow, students, funders, accs] = await Promise.all([
    dq,
    lq,
    db.from("bursaries").select("id, funder_id, student_id"),
    db.from("pay_escrow_accounts").select("id, name, status, funder_id, accommodation_id"),
    db.from("students").select("id, first_name, last_name, student_number"),
    db.from("funders").select("id, name"),
    db.from("accommodations").select("id, name"),
  ]);
  for (const r of [disb, ledger, bursaries, escrow, students, funders, accs]) {
    if (r.error) throw new Error(r.error.message);
  }

  const bursaryById = new Map((bursaries.data ?? []).map((b) => [b.id, b]));
  const studentById = new Map((students.data ?? []).map((s) => [s.id, s]));
  const funderName = new Map((funders.data ?? []).map((f) => [f.id, f.name]));
  const accName = new Map((accs.data ?? []).map((a) => [a.id, a.name]));

  const escrowRows = escrow.data ?? [];
  /** Most specific covering escrow account: residence → funder → platform-wide. */
  const cover = (accommodationId: string | null, funderId: string | null) =>
    (accommodationId && escrowRows.find((e) => e.accommodation_id === accommodationId)) ||
    (funderId && escrowRows.find((e) => e.funder_id === funderId && !e.accommodation_id)) ||
    escrowRows.find((e) => !e.funder_id && !e.accommodation_id) ||
    null;

  // Escrow movements: outflow ledger entries tied to a disbursement.
  const movements = (ledger.data ?? []).filter(
    (t) => t.source === "disbursement" || t.disbursement_id,
  );
  const movementByDisb = new Map<string, (typeof movements)[number][]>();
  const orphans: (typeof movements)[number][] = [];
  for (const m of movements) {
    if (m.disbursement_id) {
      const list = movementByDisb.get(m.disbursement_id) ?? [];
      list.push(m);
      movementByDisb.set(m.disbursement_id, list);
    } else {
      orphans.push(m);
    }
  }

  const lines: ReconLine[] = [];

  for (const d of disb.data ?? []) {
    const bursary = d.bursary_id ? bursaryById.get(d.bursary_id) : null;
    const studentId = d.student_id ?? bursary?.student_id ?? null;
    const student = studentId ? studentById.get(studentId) : null;
    const funderId = bursary?.funder_id ?? null;
    const matched = movementByDisb.get(d.id) ?? [];
    const accommodationId = matched.find((m) => m.accommodation_id)?.accommodation_id ?? null;
    const acc = cover(accommodationId, funderId);
    const disbursed = money(num(d.amount));
    const escrowAmount = money(matched.reduce((s, m) => s + num(m.amount), 0));
    const variance = money(escrowAmount - disbursed);

    let issue: ReconIssue = "matched";
    if (!acc) issue = "no_escrow_account";
    else if (!matched.length) issue = "no_escrow_movement";
    else if (Math.abs(variance) >= 0.01) issue = "amount_mismatch";
    else if (acc.status !== "approved") issue = "escrow_not_approved";

    lines.push({
      id: d.id,
      kind: "disbursement",
      studentId,
      studentName: student
        ? `${student.first_name ?? ""} ${student.last_name ?? ""}`.trim() || "Unknown student"
        : "Unknown student",
      studentNumber: student?.student_number ?? null,
      funderId,
      funderName: (funderId && funderName.get(funderId)) || "Unassigned funder",
      accommodationId,
      accommodationName: accommodationId ? (accName.get(accommodationId) ?? null) : null,
      escrowAccountId: acc?.id ?? null,
      escrowAccountName: acc?.name ?? null,
      escrowStatus: acc?.status ?? null,
      category: String(d.category ?? "other"),
      date: d.paid_at ?? d.scheduled_for ?? null,
      disbursedAmount: disbursed,
      escrowAmount,
      variance,
      issue,
      detail: ISSUE_TEXT[issue],
      reference: d.reference ?? null,
    });
  }

  for (const m of orphans) {
    const student = m.student_id ? studentById.get(m.student_id) : null;
    const acc = cover(m.accommodation_id ?? null, m.funder_id ?? null);
    const amount = money(num(m.amount));
    lines.push({
      id: m.id,
      kind: "movement",
      studentId: m.student_id ?? null,
      studentName: student
        ? `${student.first_name ?? ""} ${student.last_name ?? ""}`.trim() || "Unallocated"
        : "Unallocated",
      studentNumber: student?.student_number ?? null,
      funderId: m.funder_id ?? null,
      funderName: (m.funder_id && funderName.get(m.funder_id)) || "Unassigned funder",
      accommodationId: m.accommodation_id ?? null,
      accommodationName: m.accommodation_id ? (accName.get(m.accommodation_id) ?? null) : null,
      escrowAccountId: acc?.id ?? null,
      escrowAccountName: acc?.name ?? null,
      escrowStatus: acc?.status ?? null,
      category: String(m.source ?? "other"),
      date: m.txn_date ?? null,
      disbursedAmount: 0,
      escrowAmount: amount,
      variance: amount,
      issue: "orphan_movement",
      detail: ISSUE_TEXT.orphan_movement,
      reference: m.reference ?? m.description ?? null,
    });
  }

  const group = (
    keyOf: (l: ReconLine) => { key: string; label: string; sublabel: string | null },
  ) => {
    const map = new Map<string, ReconGroup>();
    for (const l of lines) {
      const k = keyOf(l);
      const g = map.get(k.key) ?? {
        key: k.key,
        label: k.label,
        sublabel: k.sublabel,
        disbursedTotal: 0,
        escrowTotal: 0,
        variance: 0,
        lines: 0,
        issues: 0,
      };
      g.disbursedTotal = money(g.disbursedTotal + l.disbursedAmount);
      g.escrowTotal = money(g.escrowTotal + l.escrowAmount);
      g.variance = money(g.escrowTotal - g.disbursedTotal);
      g.lines += 1;
      if (l.issue !== "matched") g.issues += 1;
      map.set(k.key, g);
    }
    return Array.from(map.values()).sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance));
  };

  const byInstitution = group((l) => ({
    key: l.escrowAccountId ?? l.funderId ?? l.accommodationId ?? "unassigned",
    label: l.escrowAccountName ?? l.funderName,
    sublabel:
      l.accommodationName ??
      (l.escrowStatus ? `Escrow ${l.escrowStatus.replace("_", " ")}` : "No escrow account"),
  }));

  const byStudent = group((l) => ({
    key: l.studentId ?? `unallocated-${l.id}`,
    label: l.studentName,
    sublabel: l.studentNumber ?? l.funderName,
  }));

  const issues = lines.filter((l) => l.issue !== "matched");
  const disbursed = money(lines.reduce((s, l) => s + l.disbursedAmount, 0));
  const escrowTotal = money(lines.reduce((s, l) => s + l.escrowAmount, 0));

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      disbursed,
      escrowMovements: escrowTotal,
      variance: money(escrowTotal - disbursed),
      lines: lines.length,
      issues: issues.length,
      unmatched: lines.filter(
        (l) => l.issue === "no_escrow_movement" || l.issue === "orphan_movement",
      ).length,
    },
    lines: lines.sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance)),
    byInstitution,
    byStudent,
  };
}
