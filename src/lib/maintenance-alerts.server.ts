/**
 * Maintenance spike alerts.
 *
 * Evaluates the last 30 days of maintenance load per building for an account
 * and raises an alert when open issues, urgent issues, or the demand score
 * cross the account's configured thresholds. Delivered as an in-app notice
 * and/or email (Resend via the connector gateway), with a per-building
 * cooldown so a sustained spike does not alert every day.
 */

import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

const DAY = 86_400_000;
const WINDOW_DAYS = 30;
const OPEN_STATUSES = new Set(["open", "assigned", "in_progress", "awaiting_parts"]);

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
const catLabel = (c: string) => CATEGORY_LABELS[c] ?? c;
const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );

export type AlertThresholds = {
  openThreshold: number;
  urgentThreshold: number;
  scoreThreshold: number;
};

export type BuildingSpike = {
  accommodationId: string;
  buildingName: string;
  total: number;
  open: number;
  urgent: number;
  riskScore: number;
  topIssues: Array<{ category: string; count: number }>;
  breached: string[];
};

export type AlertSetting = {
  id: string;
  owner_user_id: string;
  enabled: boolean;
  open_threshold: number;
  urgent_threshold: number;
  score_threshold: number;
  email_enabled: boolean;
  in_app_enabled: boolean;
  extra_recipients: string[];
  cooldown_hours: number;
};

/** Score the last 30 days of maintenance per building for one account. */
export async function evaluateBuildingSpikes(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  ownerUserId: string,
  thresholds: AlertThresholds,
): Promise<{ buildings: BuildingSpike[]; spikes: BuildingSpike[]; from: string }> {
  const from = new Date(Date.now() - WINDOW_DAYS * DAY);

  const { data: accs, error: accErr } = await client
    .from("accommodations")
    .select("id, name")
    .eq("owner_user_id", ownerUserId);
  if (accErr) throw new Error(accErr.message);
  const buildings = (accs ?? []) as Array<{ id: string; name: string }>;
  if (buildings.length === 0)
    return { buildings: [], spikes: [], from: from.toISOString().slice(0, 10) };

  const { data: reqs, error } = await client
    .from("maintenance_requests")
    .select("accommodation_id, category, status, priority, created_at, completed_at")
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
    categories: Map<string, number>;
    last: number;
  };
  const agg = new Map<string, Acc>();
  const now = Date.now();

  for (const r of (reqs ?? []) as Array<{
    accommodation_id: string;
    category: string | null;
    status: string | null;
    priority: string | null;
    created_at: string;
    completed_at: string | null;
  }>) {
    const a = agg.get(r.accommodation_id) ?? {
      total: 0,
      open: 0,
      urgent: 0,
      categories: new Map(),
      last: 0,
    };
    const open = !r.completed_at && OPEN_STATUSES.has(String(r.status ?? "open"));
    const created = new Date(r.created_at).getTime();
    const category = String(r.category ?? "other");
    a.total += 1;
    if (open) a.open += 1;
    if (r.priority === "urgent") a.urgent += 1;
    a.categories.set(category, (a.categories.get(category) ?? 0) + 1);
    if (created > a.last) a.last = created;
    agg.set(r.accommodation_id, a);
  }

  const rows: BuildingSpike[] = buildings.map((b) => {
    const a = agg.get(b.id);
    if (!a) {
      return {
        accommodationId: b.id,
        buildingName: b.name,
        total: 0,
        open: 0,
        urgent: 0,
        riskScore: 0,
        topIssues: [],
        breached: [],
      };
    }
    const repeats = [...a.categories.values()].reduce((s, n) => s + Math.max(0, n - 1), 0);
    const recency = a.last ? Math.max(0, 1 - (now - a.last) / DAY / 30) : 0;
    const riskScore = Math.round(
      Math.min(100, a.total * 8 + a.open * 12 + repeats * 10 + recency * 20),
    );
    const breached: string[] = [];
    if (a.open >= thresholds.openThreshold)
      breached.push(`${a.open} open issues (limit ${thresholds.openThreshold})`);
    if (a.urgent >= thresholds.urgentThreshold)
      breached.push(`${a.urgent} urgent issues (limit ${thresholds.urgentThreshold})`);
    if (riskScore >= thresholds.scoreThreshold)
      breached.push(`demand score ${riskScore} (limit ${thresholds.scoreThreshold})`);
    return {
      accommodationId: b.id,
      buildingName: b.name,
      total: a.total,
      open: a.open,
      urgent: a.urgent,
      riskScore,
      topIssues: [...a.categories.entries()]
        .sort((x, y) => y[1] - x[1])
        .slice(0, 3)
        .map(([category, count]) => ({ category, count })),
      breached,
    };
  });

  rows.sort((a, b) => b.open - a.open || b.riskScore - a.riskScore);
  return {
    buildings: rows,
    spikes: rows.filter((r) => r.breached.length > 0),
    from: from.toISOString().slice(0, 10),
  };
}

function alertHtml(spikes: BuildingSpike[]) {
  const rows = spikes
    .map(
      (s) => `<tr>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;font-weight:600">${esc(s.buildingName)}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${s.open} / ${s.total}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${s.urgent}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${s.riskScore}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${esc(s.topIssues.map((i) => `${catLabel(i.category)} (${i.count})`).join(", ") || "—")}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb">${esc(s.breached.join("; "))}</td>
    </tr>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <div style="max-width:760px;margin:0 auto;padding:24px">
    <h1 style="font-size:20px;margin:0 0 4px">Maintenance spike alert</h1>
    <p style="margin:0 0 16px;color:#4b5563;font-size:13px">Buildings that crossed your thresholds in the last 30 days.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="text-align:left;background:#f3f4f6">
        <th style="padding:8px 10px">Building</th>
        <th style="padding:8px 10px">Open / logged</th>
        <th style="padding:8px 10px">Urgent</th>
        <th style="padding:8px 10px">Demand</th>
        <th style="padding:8px 10px">Top issues</th>
        <th style="padding:8px 10px">Thresholds crossed</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="margin:20px 0 0;color:#6b7280;font-size:12px">Sent by Grow-Link maintenance alerts.</p>
  </div>
</body></html>`;
}

function alertText(spikes: BuildingSpike[]) {
  return [
    "Maintenance spike alert (last 30 days)",
    "",
    ...spikes.map(
      (s) =>
        `- ${s.buildingName}: ${s.open} open of ${s.total} logged, ${s.urgent} urgent, demand score ${s.riskScore}. Crossed: ${s.breached.join("; ")}.`,
    ),
  ].join("\n");
}

export type AlertRunResult = {
  ownerUserId: string;
  checked: number;
  alerted: BuildingSpike[];
  suppressed: string[];
  emailed: string[];
  inApp: boolean;
  status: "sent" | "skipped" | "failed";
  error?: string;
};

/** Evaluate one account's buildings and deliver alerts for any fresh spikes. */
export async function runAlertsForOwner(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  setting: AlertSetting,
  opts: { ignoreCooldown?: boolean } = {},
): Promise<AlertRunResult> {
  const { buildings, spikes } = await evaluateBuildingSpikes(supabaseAdmin, setting.owner_user_id, {
    openThreshold: setting.open_threshold,
    urgentThreshold: setting.urgent_threshold,
    scoreThreshold: setting.score_threshold,
  });

  const result: AlertRunResult = {
    ownerUserId: setting.owner_user_id,
    checked: buildings.length,
    alerted: [],
    suppressed: [],
    emailed: [],
    inApp: false,
    status: "skipped",
  };

  let fresh = spikes;
  if (!opts.ignoreCooldown && spikes.length) {
    const since = new Date(
      Date.now() - Math.max(1, setting.cooldown_hours) * 3_600_000,
    ).toISOString();
    const { data: recent } = await supabaseAdmin
      .from("maintenance_alert_events")
      .select("accommodation_id")
      .eq("owner_user_id", setting.owner_user_id)
      .eq("status", "sent")
      .gte("created_at", since);
    const quiet = new Set(
      (recent ?? []).map((r: { accommodation_id: string | null }) => r.accommodation_id),
    );
    fresh = spikes.filter((s) => !quiet.has(s.accommodationId));
    result.suppressed = spikes
      .filter((s) => quiet.has(s.accommodationId))
      .map((s) => s.buildingName);
  }

  await supabaseAdmin
    .from("maintenance_alert_settings")
    .update({ last_checked_at: new Date().toISOString() })
    .eq("id", setting.id);

  if (fresh.length === 0) return result;

  result.alerted = fresh;
  let error: string | null = null;

  if (setting.in_app_enabled) {
    const { error: nErr } = await supabaseAdmin.from("notifications").insert({
      user_id: setting.owner_user_id,
      category: "maintenance",
      event_type: "maintenance_spike_alert",
      title: `Maintenance spike: ${fresh.length} building${fresh.length === 1 ? "" : "s"} above threshold`,
      body: fresh
        .map((s) => `${s.buildingName}: ${s.open} open, ${s.urgent} urgent, score ${s.riskScore}`)
        .join(" · ")
        .slice(0, 500),
      link: "/admin/maintenance-insights",
      metadata: {
        window_days: WINDOW_DAYS,
        buildings: fresh.map((s) => ({
          id: s.accommodationId,
          open: s.open,
          urgent: s.urgent,
          score: s.riskScore,
        })),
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
            subject: `Maintenance spike alert — ${fresh.length} building${fresh.length === 1 ? "" : "s"} above threshold`,
            html: alertHtml(fresh),
            text: alertText(fresh),
          });
        } else {
          await sendSesEmail({
            to: [...recipients],
            subject: `Maintenance spike alert — ${fresh.length} building${fresh.length === 1 ? "" : "s"} above threshold`,
            text: alertText(fresh),
            html: alertHtml(fresh),
          });
        }
        result.emailed = [...recipients];
      } catch (e) {
        const message = (e as Error).message;
        console.error(`Maintenance alert email failed: ${message}`);
        error = message.slice(0, 500);
      }
    }
  }

  const delivered = result.inApp || result.emailed.length > 0;
  result.status = delivered ? "sent" : "failed";
  if (!delivered && error) result.error = error;

  await supabaseAdmin.from("maintenance_alert_events").insert(
    fresh.map((s) => ({
      owner_user_id: setting.owner_user_id,
      accommodation_id: s.accommodationId,
      building_name: s.buildingName,
      open_count: s.open,
      urgent_count: s.urgent,
      risk_score: s.riskScore,
      breached: s.breached,
      channel:
        result.emailed.length && result.inApp
          ? "email+in_app"
          : result.emailed.length
            ? "email"
            : "in_app",
      status: result.status,
      recipients: result.emailed,
      error: error ? error.slice(0, 1000) : null,
    })),
  );

  return result;
}

/** Run alert checks for every account with alerts switched on. Called by cron. */
export async function runDueAlerts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  opts: { limit?: number } = {},
) {
  const { data, error } = await supabaseAdmin
    .from("maintenance_alert_settings")
    .select(
      "id, owner_user_id, enabled, open_threshold, urgent_threshold, score_threshold, email_enabled, in_app_enabled, extra_recipients, cooldown_hours",
    )
    .eq("enabled", true)
    .limit(opts.limit ?? 200);
  if (error) throw new Error(error.message);

  const results: AlertRunResult[] = [];
  for (const s of (data ?? []) as AlertSetting[]) {
    try {
      results.push(await runAlertsForOwner(supabaseAdmin, s));
    } catch (err) {
      results.push({
        ownerUserId: s.owner_user_id,
        checked: 0,
        alerted: [],
        suppressed: [],
        emailed: [],
        inApp: false,
        status: "failed",
        error: err instanceof Error ? err.message : "Alert check failed",
      });
    }
  }
  return {
    accounts: data?.length ?? 0,
    alerted: results.filter((r) => r.status === "sent").length,
    results,
  };
}
