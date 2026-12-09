/**
 * Grow-Link Thrive alert escalation worker.
 *
 * Scans open risk alerts and sends, at most once per alert per event:
 *  - `thrive_alert_opened`   — as soon as an alert exists
 *  - `thrive_followup_due`   — when the response deadline is within the
 *                              configured lead time and the required
 *                              follow-ups are not yet documented
 *  - `thrive_alert_escalated`— when the deadline passed by the configured
 *                              grace period without the required follow-ups
 *
 * Delivery per recipient honours their `thrive_notification_prefs`.
 */
import { notifyThriveEvent, type ThriveRecipient } from "@/lib/thrive-notify.server";
import {
  DEFAULT_ESCALATION_SETTINGS,
  type ThriveEscalationSettings,
  type ThriveEventType,
} from "@/lib/thrive-notifications";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

const CLOSED = new Set(["closed", "resolved", "cancelled"]);

export type ThriveEscalationResult = {
  scanned: number;
  notified: number;
  escalated: number;
  skipped: number;
  events: Array<{ alertId: string; event: ThriveEventType; recipients: number; channels: number }>;
};

const dayDiff = (target: string, now: Date) =>
  Math.round((new Date(`${target}T00:00:00Z`).getTime() - now.getTime()) / 86_400_000);

const fmtDate = (d: string | null) =>
  d
    ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-ZA", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const playbookText = (playbook: unknown): string => {
  if (!playbook) return "—";
  if (Array.isArray(playbook))
    return playbook.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join("; ");
  if (typeof playbook === "object") {
    const actions = (playbook as Record<string, unknown>).actions;
    if (Array.isArray(actions)) return actions.map(String).join("; ");
  }
  return String(playbook);
};

export async function runThriveEscalation(
  supabaseAdmin: SupabaseClient<Database>,
  opts: { limit?: number; now?: Date } = {},
): Promise<ThriveEscalationResult> {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 100;
  const result: ThriveEscalationResult = {
    scanned: 0,
    notified: 0,
    escalated: 0,
    skipped: 0,
    events: [],
  };

  const { data: settingsRow } = await supabaseAdmin
    .from("thrive_escalation_settings")
    .select(
      "enabled, reminder_lead_days, escalate_after_days, notify_student, escalation_emails, escalation_phones",
    )
    .eq("id", "global")
    .maybeSingle();
  const settings: ThriveEscalationSettings = {
    ...DEFAULT_ESCALATION_SETTINGS,
    ...(settingsRow ?? {}),
  };
  if (!settings.enabled) return result;

  const { data: alerts, error } = await supabaseAdmin
    .from("thrive_risk_alerts")
    .select(
      "id, programme_id, band, risk_band, status, advisor, assigned_to, required_followups, respond_by, escalated, playbook, pass_probability, closure_note",
    )
    .order("respond_by", { ascending: true })
    .limit(limit);
  if (error) throw error;

  const rows = (alerts ?? []).filter((a) => !CLOSED.has(String(a.status ?? "open")));
  result.scanned = rows.length;
  if (!rows.length) return result;

  const ids = rows.map((a) => a.id);
  const { data: sentRows } = await supabaseAdmin
    .from("thrive_alert_notifications")
    .select("alert_id, event_type")
    .in("alert_id", ids);
  const already = new Set((sentRows ?? []).map((r) => `${r.alert_id}:${r.event_type}`));

  const { data: followupRows } = await supabaseAdmin
    .from("thrive_alert_followups")
    .select("alert_id")
    .in("alert_id", ids);
  const followupCount = new Map<string, number>();
  for (const f of followupRows ?? [])
    followupCount.set(f.alert_id, (followupCount.get(f.alert_id) ?? 0) + 1);

  const programmeIds = [...new Set(rows.map((a) => a.programme_id).filter(Boolean))];
  const { data: programmes } = await supabaseAdmin
    .from("support_programmes")
    .select(
      "id, qualification, student_id, students:student_id (first_name, last_name, email, phone, user_id)",
    )
    .in("id", programmeIds.length ? programmeIds : ["00000000-0000-0000-0000-000000000000"]);
  const progById = new Map((programmes ?? []).map((p) => [p.id, p]));

  const assignedIds = [
    ...new Set(rows.map((a) => a.assigned_to).filter((id): id is string => id != null)),
  ];
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, email, phone")
    .in("id", assignedIds.length ? assignedIds : ["00000000-0000-0000-0000-000000000000"]);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));

  // Managers / super admins receive escalations.
  const { data: managerRoles } = await supabaseAdmin
    .from("user_roles")
    .select("user_id, role")
    .in("role", ["super_admin", "manager"]);
  const managerIds = [...new Set((managerRoles ?? []).map((r) => r.user_id))];
  const { data: managerProfiles } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, email, phone")
    .in("id", managerIds.length ? managerIds : ["00000000-0000-0000-0000-000000000000"]);

  const record = async (
    alertId: string,
    event: ThriveEventType,
    recipients: number,
    channels: number,
    detail: string,
  ) => {
    await supabaseAdmin
      .from("thrive_alert_notifications")
      .upsert(
        { alert_id: alertId, event_type: event, recipients, channels_sent: channels, detail },
        { onConflict: "alert_id,event_type" },
      );
    result.events.push({ alertId, event, recipients, channels });
    result.notified += channels;
  };

  for (const alert of rows) {
    const prog = progById.get(alert.programme_id);
    const student = prog?.students ?? null;
    const logged = followupCount.get(alert.id) ?? 0;
    const required = Number(alert.required_followups ?? 0);
    const band = String(alert.band ?? alert.risk_band ?? "Amber");
    const remaining = alert.respond_by ? dayDiff(alert.respond_by, now) : null;

    const vars: Record<string, string> = {
      student_name: student
        ? `${student.first_name ?? ""} ${student.last_name ?? ""}`.trim()
        : "Student",
      qualification: prog?.qualification ?? "—",
      band,
      advisor: alert.advisor ?? "Unassigned",
      pass_probability:
        alert.pass_probability == null
          ? "—"
          : `${Math.round(Number(alert.pass_probability) * (Number(alert.pass_probability) <= 1 ? 100 : 1))}%`,
      required_followups: String(required),
      followups_logged: String(logged),
      respond_by: fmtDate(alert.respond_by),
      days_remaining: remaining == null ? "—" : String(Math.max(remaining, 0)),
      days_overdue: remaining == null ? "—" : String(Math.max(-remaining, 0)),
      playbook: playbookText(alert.playbook),
      closure_note: alert.closure_note ?? "—",
    };

    const advisorProfile = alert.assigned_to ? profileById.get(alert.assigned_to) : null;
    const baseRecipients: ThriveRecipient[] = [];
    if (advisorProfile) {
      baseRecipients.push({
        userId: advisorProfile.id,
        name: advisorProfile.full_name ?? "Advisor",
        email: advisorProfile.email,
        phone: advisorProfile.phone,
        link: "/admin/thrive-alerts",
      });
    }
    if (settings.notify_student && student?.user_id) {
      baseRecipients.push({
        userId: student.user_id,
        name: `${student.first_name ?? ""}`.trim() || "Student",
        email: student.email,
        phone: student.phone,
        link: "/portal/thrive",
      });
    }

    const dispatch = async (event: ThriveEventType, recipients: ThriveRecipient[]) => {
      if (already.has(`${alert.id}:${event}`)) return false;
      if (!recipients.length) {
        result.skipped += 1;
        return false;
      }
      let channels = 0;
      for (const r of recipients)
        channels += await notifyThriveEvent(supabaseAdmin, event, r, vars);
      await record(alert.id, event, recipients.length, channels, `${band} alert`);
      already.add(`${alert.id}:${event}`);
      return true;
    };

    // 1. New alert
    await dispatch("thrive_alert_opened", baseRecipients);

    if (alert.respond_by == null || remaining == null) continue;
    const outstanding = logged < required;

    // 2. Reminder before the deadline
    if (outstanding && remaining >= 0 && remaining <= settings.reminder_lead_days) {
      await dispatch("thrive_followup_due", baseRecipients);
    }

    // 3. Escalation after the deadline
    if (outstanding && -remaining >= settings.escalate_after_days) {
      const escalationRecipients: ThriveRecipient[] = [...baseRecipients];
      for (const m of managerProfiles ?? []) {
        if (escalationRecipients.some((r) => r.userId === m.id)) continue;
        escalationRecipients.push({
          userId: m.id,
          name: m.full_name ?? "Support manager",
          email: m.email,
          phone: m.phone,
        });
      }
      for (const email of settings.escalation_emails ?? []) {
        escalationRecipients.push({
          userId: null,
          name: "Escalation contact",
          email,
          forceChannels: true,
        });
      }
      for (const phone of settings.escalation_phones ?? []) {
        escalationRecipients.push({
          userId: null,
          name: "Escalation contact",
          phone,
          forceChannels: true,
        });
      }
      const did = await dispatch("thrive_alert_escalated", escalationRecipients);
      if (did) {
        result.escalated += 1;
        await supabaseAdmin
          .from("thrive_risk_alerts")
          .update({ escalated: true, escalated_at: new Date().toISOString() })
          .eq("id", alert.id);
      }
    }
  }

  return result;
}
