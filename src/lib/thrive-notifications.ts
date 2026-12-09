/**
 * Grow-Link Thrive risk-alert notification settings.
 *
 * Student Success Advisors and support managers choose, per alert event,
 * whether they receive an email, an SMS and/or an in-portal notice, and may
 * override the wording with their own templates. A shared escalation setting
 * controls reminder lead time, escalation delay and the extra contacts copied
 * when a response deadline passes.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ThriveEventType =
  | "thrive_alert_opened"
  | "thrive_followup_due"
  | "thrive_alert_escalated"
  | "thrive_alert_closed";

export type ThriveNotificationPref = {
  event_type: ThriveEventType;
  email: boolean;
  sms: boolean;
  in_portal: boolean;
  email_subject_template: string | null;
  email_body_template: string | null;
  sms_body_template: string | null;
};

export type ThriveEventDef = {
  value: ThriveEventType;
  label: string;
  description: string;
  defaults: { subject: string; body: string; sms: string };
};

export const THRIVE_EVENTS: ThriveEventDef[] = [
  {
    value: "thrive_alert_opened",
    label: "New risk alert opened",
    description: "A progression assessment opened a Green, Amber or Red alert for a student.",
    defaults: {
      subject: "Thrive {{band}} alert — {{student_name}}",
      body: "Hello {{recipient_name}},\n\nA {{band}} risk alert was opened for {{student_name}} ({{qualification}}).\nPass probability: {{pass_probability}}\nRequired follow-ups: {{required_followups}}\nRespond by: {{respond_by}}\n\nPlaybook: {{playbook}}\n\n— Grow-Link Thrive",
      sms: "Grow-Link Thrive: {{band}} alert for {{student_name}}. Respond by {{respond_by}} with {{required_followups}} documented follow-up(s).",
    },
  },
  {
    value: "thrive_followup_due",
    label: "Follow-ups due soon",
    description:
      "The response deadline is approaching and the required follow-ups are not yet documented.",
    defaults: {
      subject: "Follow-ups due — {{student_name}} ({{band}})",
      body: "Hello {{recipient_name}},\n\nThe {{band}} alert for {{student_name}} is due on {{respond_by}} ({{days_remaining}} day(s) left).\nDocumented follow-ups: {{followups_logged}} of {{required_followups}}.\n\nPlease log the outstanding follow-ups before the deadline.\n\n— Grow-Link Thrive",
      sms: "Grow-Link Thrive: {{student_name}} ({{band}}) due {{respond_by}}. {{followups_logged}}/{{required_followups}} follow-ups logged.",
    },
  },
  {
    value: "thrive_alert_escalated",
    label: "Deadline passed — escalation",
    description:
      "The response deadline passed without the required follow-ups; the alert escalates to the support manager and escalation contacts.",
    defaults: {
      subject: "ESCALATED — {{student_name}} {{band}} alert overdue",
      body: "Hello {{recipient_name}},\n\nThe {{band}} alert for {{student_name}} was due on {{respond_by}} and is now {{days_overdue}} day(s) overdue.\nDocumented follow-ups: {{followups_logged}} of {{required_followups}}.\nAdvisor: {{advisor}}\n\nThis alert has been escalated for immediate attention.\n\n— Grow-Link Thrive",
      sms: "Grow-Link Thrive ESCALATION: {{student_name}} ({{band}}) overdue by {{days_overdue}} day(s). {{followups_logged}}/{{required_followups}} follow-ups.",
    },
  },
  {
    value: "thrive_alert_closed",
    label: "Alert closed",
    description: "An advisor documented the required follow-ups and closed the alert.",
    defaults: {
      subject: "Alert closed — {{student_name}} ({{band}})",
      body: "Hello {{recipient_name}},\n\nThe {{band}} alert for {{student_name}} was closed with {{followups_logged}} documented follow-up(s).\nClosure note: {{closure_note}}\n\n— Grow-Link Thrive",
      sms: "Grow-Link Thrive: {{student_name}} ({{band}}) alert closed.",
    },
  },
];

const isThriveEventType = (value: string): value is ThriveEventType =>
  THRIVE_EVENTS.some((event) => event.value === value);

export const THRIVE_TEMPLATE_PLACEHOLDERS = [
  "recipient_name",
  "student_name",
  "qualification",
  "band",
  "advisor",
  "pass_probability",
  "required_followups",
  "followups_logged",
  "respond_by",
  "days_remaining",
  "days_overdue",
  "playbook",
  "closure_note",
] as const;

export type ThriveEscalationSettings = {
  enabled: boolean;
  reminder_lead_days: number;
  escalate_after_days: number;
  notify_student: boolean;
  escalation_emails: string[];
  escalation_phones: string[];
};

export const DEFAULT_ESCALATION_SETTINGS: ThriveEscalationSettings = {
  enabled: true,
  reminder_lead_days: 2,
  escalate_after_days: 1,
  notify_student: false,
  escalation_emails: [],
  escalation_phones: [],
};

export function defaultThrivePref(event: ThriveEventType): ThriveNotificationPref {
  return {
    event_type: event,
    email: true,
    sms: event === "thrive_alert_escalated",
    in_portal: true,
    email_subject_template: null,
    email_body_template: null,
    sms_body_template: null,
  };
}

/** Replaces {{placeholder}} tokens; unknown tokens are stripped. */
export function renderThriveTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => vars[k] ?? "");
}

export function useThriveNotificationPrefs(userId: string | null | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["thrive-notification-prefs", userId],
    queryFn: async (): Promise<Record<string, ThriveNotificationPref>> => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("thrive_notification_prefs")
        .select(
          "event_type, email, sms, in_portal, email_subject_template, email_body_template, sms_body_template",
        )
        .eq("user_id", userId);
      if (error) throw error;
      const out: Record<string, ThriveNotificationPref> = {};
      for (const e of THRIVE_EVENTS) out[e.value] = defaultThrivePref(e.value);
      for (const row of data ?? []) {
        if (isThriveEventType(row.event_type)) {
          out[row.event_type] = { ...row, event_type: row.event_type };
        }
      }
      return out;
    },
  });
}

export function useThriveEscalationSettings() {
  return useQuery({
    queryKey: ["thrive-escalation-settings"],
    queryFn: async (): Promise<ThriveEscalationSettings> => {
      const { data, error } = await supabase
        .from("thrive_escalation_settings")
        .select(
          "enabled, reminder_lead_days, escalate_after_days, notify_student, escalation_emails, escalation_phones",
        )
        .eq("id", "global")
        .maybeSingle();
      if (error) throw error;
      return {
        ...DEFAULT_ESCALATION_SETTINGS,
        ...((data ?? {}) as Partial<ThriveEscalationSettings>),
      };
    },
  });
}
