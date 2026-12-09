/**
 * Scheduled maintenance digest reports.
 *
 * Builds a per-account digest of maintenance load and projected issues by
 * building, then delivers it by email (Resend via the connector gateway) and
 * as an in-app notification. Used by the daily cron route and by the
 * "send now" action.
 */

import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

const DAY = 86_400_000;

export const CATEGORY_LABELS: Record<string, string> = {
  electrical: "Electrical",
  plumbing: "Plumbing",
  hot_water: "Hot water",
  cleaning: "Cleaning",
  waste: "Waste & bins",
  doors_windows: "Doors & windows",
  appliances: "Appliances",
  carpentry: "Carpentry",
  security: "Security",
  other: "Other",
};
const catLabel = (c: string | null) => (c ? (CATEGORY_LABELS[c] ?? c) : "—");
const money = (n: number) => `R${Math.round(n).toLocaleString("en-ZA")}`;

export type DigestBuilding = {
  id: string;
  name: string;
  total: number;
  open: number;
  urgent: number;
  avgDaysToClose: number | null;
  cost: number;
  riskScore: number;
  topIssues: Array<{ category: string; count: number }>;
  projected: Array<{ category: string; expected: number }>;
};

export type OwnerDigest = {
  months: number;
  from: string;
  totals: { requests: number; open: number; urgent: number; cost: number; buildings: number };
  buildings: DigestBuilding[];
};

const OPEN_STATUSES = new Set(["open", "assigned", "in_progress", "awaiting_parts"]);

/** Aggregate maintenance load + 30-day projection for every building an account owns. */
export async function buildOwnerDigest(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  ownerUserId: string,
  months: number,
): Promise<OwnerDigest> {
  const window = Math.min(24, Math.max(1, months));
  const from = new Date(Date.now() - window * 30 * DAY);

  const { data: accs, error: accErr } = await supabaseAdmin
    .from("accommodations")
    .select("id, name")
    .eq("owner_user_id", ownerUserId);
  if (accErr) throw new Error(accErr.message);

  const buildings = (accs ?? []) as Array<{ id: string; name: string }>;
  const empty: OwnerDigest = {
    months: window,
    from: from.toISOString().slice(0, 10),
    totals: { requests: 0, open: 0, urgent: 0, cost: 0, buildings: buildings.length },
    buildings: [],
  };
  if (buildings.length === 0) return empty;

  const { data: reqs, error } = await supabaseAdmin
    .from("maintenance_requests")
    .select(
      "id, accommodation_id, category, status, priority, created_at, completed_at, final_cost, quoted_cost",
    )
    .in(
      "accommodation_id",
      buildings.map((b) => b.id),
    )
    .gte("created_at", from.toISOString())
    .limit(5000);
  if (error) throw new Error(error.message);

  type Acc = {
    total: number;
    open: number;
    urgent: number;
    cost: number;
    closeDays: number[];
    categories: Map<string, number>;
    recent: Map<string, number>;
    lastReported: number;
  };
  const agg = new Map<string, Acc>();
  const now = Date.now();
  const recentFrom = now - 90 * DAY;

  let requests = 0;
  let openTotal = 0;
  let urgentTotal = 0;
  let costTotal = 0;

  for (const r of (reqs ?? []) as Array<{
    accommodation_id: string;
    category: string | null;
    status: string | null;
    priority: string | null;
    created_at: string;
    completed_at: string | null;
    final_cost: number | null;
    quoted_cost: number | null;
  }>) {
    const fallback: Acc = {
      total: 0,
      open: 0,
      urgent: 0,
      cost: 0,
      closeDays: [],
      categories: new Map(),
      recent: new Map(),
      lastReported: 0,
    };
    const a = agg.get(r.accommodation_id) ?? fallback;
    const open = !r.completed_at && OPEN_STATUSES.has(String(r.status ?? "open"));
    const cost = Number(r.final_cost ?? r.quoted_cost ?? 0) || 0;
    const created = new Date(r.created_at).getTime();
    const category = String(r.category ?? "other");

    a.total += 1;
    if (open) a.open += 1;
    if (r.priority === "urgent") a.urgent += 1;
    a.cost += cost;
    if (r.completed_at) {
      a.closeDays.push(Math.max(0, (new Date(r.completed_at).getTime() - created) / DAY));
    }
    a.categories.set(category, (a.categories.get(category) ?? 0) + 1);
    if (created >= recentFrom) a.recent.set(category, (a.recent.get(category) ?? 0) + 1);
    if (created > a.lastReported) a.lastReported = created;
    agg.set(r.accommodation_id, a);

    requests += 1;
    if (open) openTotal += 1;
    if (r.priority === "urgent") urgentTotal += 1;
    costTotal += cost;
  }

  const rows: DigestBuilding[] = buildings
    .map((b) => {
      const a = agg.get(b.id);
      if (!a) {
        return {
          id: b.id,
          name: b.name,
          total: 0,
          open: 0,
          urgent: 0,
          avgDaysToClose: null,
          cost: 0,
          riskScore: 0,
          topIssues: [],
          projected: [],
        };
      }
      const avg = a.closeDays.length
        ? Math.round((a.closeDays.reduce((s, d) => s + d, 0) / a.closeDays.length) * 10) / 10
        : null;
      const repeats = [...a.categories.values()].reduce((s, n) => s + Math.max(0, n - 1), 0);
      const lastDays = a.lastReported ? (now - a.lastReported) / DAY : 999;
      const recency = Math.max(0, 1 - lastDays / 90);
      const riskScore = Math.round(
        Math.min(
          100,
          a.total * 8 + a.open * 12 + repeats * 10 + recency * 20 + (avg && avg > 14 ? 10 : 0),
        ),
      );
      return {
        id: b.id,
        name: b.name,
        total: a.total,
        open: a.open,
        urgent: a.urgent,
        avgDaysToClose: avg,
        cost: Math.round(a.cost * 100) / 100,
        riskScore,
        topIssues: [...a.categories.entries()]
          .sort((x, y) => y[1] - x[1])
          .slice(0, 3)
          .map(([category, count]) => ({ category, count })),
        // 90-day run-rate projected forward one month.
        projected: [...a.recent.entries()]
          .map(([category, count]) => ({ category, expected: Math.round((count / 3) * 10) / 10 }))
          .filter((p) => p.expected >= 0.5)
          .sort((x, y) => y.expected - x.expected)
          .slice(0, 3),
      };
    })
    .sort((a, b) => b.open - a.open || b.riskScore - a.riskScore || b.total - a.total);

  return {
    months: window,
    from: from.toISOString().slice(0, 10),
    totals: {
      requests,
      open: openTotal,
      urgent: urgentTotal,
      cost: Math.round(costTotal * 100) / 100,
      buildings: buildings.length,
    },
    buildings: rows,
  };
}

const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );

export function digestSubject(d: OwnerDigest) {
  return `Grow-Link maintenance digest — ${d.totals.open} open issue${d.totals.open === 1 ? "" : "s"} across ${d.totals.buildings} building${d.totals.buildings === 1 ? "" : "s"}`;
}

export function digestText(d: OwnerDigest) {
  const lines = [
    `Maintenance digest (last ${d.months} months, since ${d.from})`,
    `${d.totals.requests} requests logged · ${d.totals.open} still open · ${d.totals.urgent} urgent · ${money(d.totals.cost)} spend`,
    "",
    "Buildings ranked by open demand:",
  ];
  for (const b of d.buildings) {
    lines.push(
      `- ${b.name}: ${b.open} open of ${b.total} (${b.urgent} urgent), avg ${b.avgDaysToClose ?? "—"} days to close, demand score ${b.riskScore}`,
    );
    if (b.topIssues.length) {
      lines.push(
        `  Top issues: ${b.topIssues.map((i) => `${catLabel(i.category)} (${i.count})`).join(", ")}`,
      );
    }
    if (b.projected.length) {
      lines.push(
        `  Projected next 30 days: ${b.projected.map((p) => `${catLabel(p.category)} ~${p.expected}`).join(", ")}`,
      );
    }
  }
  return lines.join("\n");
}

export function digestHtml(d: OwnerDigest) {
  const rows = d.buildings
    .map(
      (b) => `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;font-weight:600">${esc(b.name)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${b.open} / ${b.total}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${b.urgent}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${b.avgDaysToClose ?? "—"}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${esc(b.topIssues.map((i) => `${catLabel(i.category)} (${i.count})`).join(", ") || "—")}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${esc(b.projected.map((p) => `${catLabel(p.category)} ~${p.expected}`).join(", ") || "—")}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${b.riskScore}</td>
      </tr>`,
    )
    .join("");

  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <div style="max-width:760px;margin:0 auto;padding:24px">
    <h1 style="font-size:20px;margin:0 0 4px">Maintenance digest</h1>
    <p style="margin:0 0 16px;color:#4b5563;font-size:13px">Last ${d.months} months (since ${d.from}).</p>
    <p style="margin:0 0 16px;font-size:14px">
      <strong>${d.totals.requests}</strong> requests logged ·
      <strong>${d.totals.open}</strong> still open ·
      <strong>${d.totals.urgent}</strong> urgent ·
      <strong>${money(d.totals.cost)}</strong> spend
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead>
        <tr style="text-align:left;background:#f3f4f6">
          <th style="padding:8px 10px">Building</th>
          <th style="padding:8px 10px">Open / total</th>
          <th style="padding:8px 10px">Urgent</th>
          <th style="padding:8px 10px">Avg days</th>
          <th style="padding:8px 10px">Top issues</th>
          <th style="padding:8px 10px">Projected next 30 days</th>
          <th style="padding:8px 10px">Demand</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="7" style="padding:12px">No buildings linked to this account yet.</td></tr>`}</tbody>
    </table>
    <p style="margin:20px 0 0;color:#6b7280;font-size:12px">
      Projections use the last 90 days of logged issues as a run rate. Sent by Grow-Link.
    </p>
  </div>
</body></html>`;
}

export type DigestSetting = {
  id: string;
  owner_user_id: string;
  frequency: "off" | "weekly" | "monthly";
  email_enabled: boolean;
  in_app_enabled: boolean;
  extra_recipients: string[];
  window_months: number;
};

export function nextDueFrom(frequency: string, from: Date) {
  if (frequency === "weekly") return new Date(from.getTime() + 7 * DAY);
  if (frequency === "monthly") return new Date(from.getTime() + 30 * DAY);
  return null;
}

export type DigestSendResult = {
  ownerUserId: string;
  buildings: number;
  open: number;
  emailed: string[];
  inApp: boolean;
  status: "sent" | "skipped" | "failed";
  error?: string;
};

/** Build and deliver one account's digest, logging the run. */
export async function sendOwnerDigest(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  setting: DigestSetting,
  opts: { schedule?: boolean } = {},
): Promise<DigestSendResult> {
  const digest = await buildOwnerDigest(
    supabaseAdmin,
    setting.owner_user_id,
    setting.window_months,
  );
  const result: DigestSendResult = {
    ownerUserId: setting.owner_user_id,
    buildings: digest.totals.buildings,
    open: digest.totals.open,
    emailed: [],
    inApp: false,
    status: "sent",
  };

  const summary = `${digest.totals.open} open of ${digest.totals.requests} requests across ${digest.totals.buildings} building(s)`;
  let error: string | null = null;

  if (setting.in_app_enabled) {
    const top = digest.buildings
      .slice(0, 3)
      .map((b) => `${b.name} (${b.open} open)`)
      .join(", ");
    const { error: nErr } = await supabaseAdmin.from("notifications").insert({
      user_id: setting.owner_user_id,
      category: "maintenance",
      event_type: "maintenance_digest",
      title: "Maintenance digest ready",
      body: `${summary}.${top ? ` Highest demand: ${top}.` : ""}`,
      link: "/admin/maintenance-insights",
      metadata: {
        months: digest.months,
        open: digest.totals.open,
        buildings: digest.totals.buildings,
      },
    });
    if (nErr) error = nErr.message;
    else result.inApp = true;
  }

  if (setting.email_enabled) {
    const recipients = new Set<string>();
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("email")
      .eq("id", setting.owner_user_id)
      .maybeSingle();
    if (profile?.email) recipients.add(String(profile.email).trim().toLowerCase());
    for (const r of setting.extra_recipients ?? []) {
      const clean = String(r).trim().toLowerCase();
      if (clean) recipients.add(clean);
    }

    if (recipients.size === 0) {
      error = error ?? "No email recipient on file";
    } else {
      const from = process.env["MAINTENANCE_FROM_EMAIL"] || process.env["REPORT_FROM_EMAIL"];
      try {
        if (from) {
          await sendEmail({
            from,
            to: [...recipients],
            subject: digestSubject(digest),
            html: digestHtml(digest),
            text: digestText(digest),
          });
        } else {
          await sendSesEmail({
            to: [...recipients],
            subject: digestSubject(digest),
            text: digestText(digest),
            html: digestHtml(digest),
          });
        }
        result.emailed = [...recipients];
      } catch (e) {
        const message = (e as Error).message;
        console.error(`Maintenance digest email failed: ${message}`);
        error = message.slice(0, 500);
      }
    }
  }

  if (error && !result.inApp && result.emailed.length === 0) {
    result.status = "failed";
    result.error = error;
  }

  await supabaseAdmin.from("maintenance_digest_runs").insert({
    owner_user_id: setting.owner_user_id,
    buildings_covered: digest.totals.buildings,
    open_issues: digest.totals.open,
    recipients: result.emailed,
    channel:
      result.emailed.length && result.inApp
        ? "email+in_app"
        : result.emailed.length
          ? "email"
          : "in_app",
    status: result.status,
    summary,
    error: error ? error.slice(0, 1000) : null,
  });

  if (opts.schedule !== false) {
    const now = new Date();
    const next = nextDueFrom(setting.frequency, now);
    await supabaseAdmin
      .from("maintenance_digest_settings")
      .update({ last_sent_at: now.toISOString(), next_due_at: next ? next.toISOString() : null })
      .eq("id", setting.id);
  }

  return result;
}

/** Deliver every digest that is due now. Called by the daily cron route. */
export async function runDueDigests(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  opts: { limit?: number; now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  const { data, error } = await supabaseAdmin
    .from("maintenance_digest_settings")
    .select(
      "id, owner_user_id, frequency, email_enabled, in_app_enabled, extra_recipients, window_months, next_due_at",
    )
    .neq("frequency", "off")
    .or(`next_due_at.is.null,next_due_at.lte.${now.toISOString()}`)
    .limit(opts.limit ?? 100);
  if (error) throw new Error(error.message);

  const results: DigestSendResult[] = [];
  for (const s of (data ?? []) as DigestSetting[]) {
    try {
      results.push(await sendOwnerDigest(supabaseAdmin, s));
    } catch (err) {
      results.push({
        ownerUserId: s.owner_user_id,
        buildings: 0,
        open: 0,
        emailed: [],
        inApp: false,
        status: "failed",
        error: err instanceof Error ? err.message : "Digest failed",
      });
    }
  }
  return {
    due: data?.length ?? 0,
    sent: results.filter((r) => r.status === "sent").length,
    results,
  };
}
