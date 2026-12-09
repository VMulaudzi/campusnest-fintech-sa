import type { SupabaseClient } from "@supabase/supabase-js";

/** One recorded action in the payment approval and release history. */
export type PayAuditRow = {
  id: string;
  at: string;
  source: "authorization" | "payout";
  action: string;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  studentName: string | null;
  category: string | null;
  amount: number | null;
  reference: string | null;
  statusBefore: string | null;
  statusAfter: string | null;
  changed: string;
};

const num = (v: unknown): number | null => {
  const parsed = Number(v);
  return v == null || v === "" || !Number.isFinite(parsed) ? null : parsed;
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function describeDetail(detail: unknown): {
  before: string | null;
  after: string | null;
  changed: string;
} {
  if (!detail) return { before: null, after: null, changed: "" };
  if (typeof detail === "string")
    return { before: null, after: null, changed: detail.slice(0, 400) };
  if (typeof detail !== "object") return { before: null, after: null, changed: String(detail) };
  const obj = detail as Record<string, unknown>;
  const before = str(obj["status_before"] ?? obj["from_status"] ?? obj["previous_status"]);
  const after = str(obj["status_after"] ?? obj["to_status"] ?? obj["new_status"] ?? obj["status"]);
  const parts = Object.entries(obj)
    .filter(([key]) => !["status_before", "status_after", "from_status", "to_status"].includes(key))
    .slice(0, 8)
    .map(
      ([key, value]) =>
        `${key.replace(/_/g, " ")}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`,
    );
  return { before, after, changed: parts.join(" · ").slice(0, 400) };
}

/**
 * Every approval, release and payment action from both the student authorization
 * trail and the payout approval trail, newest first.
 */
export async function buildPayApprovalAudit(
  supabase: SupabaseClient,
  opts: { days?: number; search?: string | null; action?: string | null } = {},
): Promise<PayAuditRow[]> {
  const days = Math.min(365, Math.max(1, opts.days ?? 30));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [authRes, payoutRes] = await Promise.all([
    supabase
      .from("pay_events")
      .select("id, created_at, action, actor_id, actor_role, detail, authorization_id")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000),
    supabase
      .from("pay_payout_events")
      .select("id, created_at, action, actor_id, actor_email, detail, amount, reference, payout_id")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const authEvents = (authRes.data ?? []) as Array<{
    id: string;
    created_at: string;
    action: string;
    actor_id: string | null;
    actor_role: string | null;
    detail: unknown;
    authorization_id: string | null;
  }>;
  const payoutEvents = (payoutRes.data ?? []) as Array<{
    id: string;
    created_at: string;
    action: string;
    actor_id: string | null;
    actor_email: string | null;
    detail: string | null;
    amount: number | string | null;
    reference: string | null;
    payout_id: string | null;
  }>;

  // Name the student and category behind each payout so the trail reads plainly.
  const payoutIds = [
    ...new Set(payoutEvents.map((e) => e.payout_id).filter((v): v is string => Boolean(v))),
  ].slice(0, 1000);
  const payoutInfo = new Map<
    string,
    { student: string | null; category: string | null; amount: number | null }
  >();
  if (payoutIds.length) {
    const { data } = await supabase
      .from("pay_student_payouts")
      .select("id, category, net_amount, students(full_name)")
      .in("id", payoutIds);
    for (const row of (data ?? []) as Array<{
      id: string;
      category: string | null;
      net_amount: number | string | null;
      students: { full_name: string | null } | Array<{ full_name: string | null }> | null;
    }>) {
      const student = Array.isArray(row.students) ? (row.students[0] ?? null) : row.students;
      payoutInfo.set(row.id, {
        student: student?.full_name ?? null,
        category: row.category,
        amount: num(row.net_amount),
      });
    }
  }

  const rows: PayAuditRow[] = [];

  for (const e of authEvents) {
    const d = describeDetail(e.detail);
    const obj = (e.detail && typeof e.detail === "object" ? e.detail : {}) as Record<
      string,
      unknown
    >;
    rows.push({
      id: `auth-${e.id}`,
      at: e.created_at,
      source: "authorization",
      action: e.action,
      actorId: e.actor_id,
      actorEmail: str(obj["actor_email"]),
      actorRole: e.actor_role,
      studentName: str(obj["student_name"]),
      category: str(obj["category"]),
      amount: num(obj["amount"]),
      reference: str(obj["reference"]) ?? e.authorization_id,
      statusBefore: d.before,
      statusAfter: d.after,
      changed: d.changed,
    });
  }

  for (const e of payoutEvents) {
    const info = e.payout_id ? (payoutInfo.get(e.payout_id) ?? null) : null;
    rows.push({
      id: `payout-${e.id}`,
      at: e.created_at,
      source: "payout",
      action: e.action,
      actorId: e.actor_id,
      actorEmail: e.actor_email,
      actorRole: null,
      studentName: info?.student ?? null,
      category: info?.category ?? null,
      amount: num(e.amount) ?? info?.amount ?? null,
      reference: e.reference ?? e.payout_id,
      statusBefore: null,
      statusAfter: e.action,
      changed: e.detail ? e.detail.slice(0, 400) : "",
    });
  }

  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const action = opts.action && opts.action !== "all" ? opts.action : null;
  const term = opts.search?.trim().toLowerCase() ?? "";
  return rows.filter((r) => {
    if (action && r.action !== action) return false;
    if (!term) return true;
    return `${r.studentName ?? ""} ${r.actorEmail ?? ""} ${r.action} ${r.reference ?? ""} ${r.category ?? ""}`
      .toLowerCase()
      .includes(term);
  });
}
