/**
 * Grow-Link Pay notification settings.
 *
 * Students and merchants choose, per release event, whether they want an
 * email, an SMS and/or an in-portal notice, and may override the wording with
 * their own template.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PayEventType =
  | "pay_schedule_month_due"
  | "pay_payment_authorized"
  | "pay_payment_released"
  | "pay_funder_directed"
  | "pay_qr_confirmed"
  | "pay_escrow_submitted"
  | "pay_escrow_decision";

export type PayNotificationPref = {
  event_type: PayEventType;
  email: boolean;
  sms: boolean;
  in_portal: boolean;
  email_subject_template: string | null;
  email_body_template: string | null;
  sms_body_template: string | null;
};

export type PayEventDef = {
  value: PayEventType;
  label: string;
  description: string;
  audience: "student" | "merchant" | "both" | "finance";
  defaults: { subject: string; body: string; sms: string };
};

export const PAY_EVENTS: PayEventDef[] = [
  {
    value: "pay_schedule_month_due",
    label: "Monthly release raised",
    description: "A month on the payment plan is loaded and the instruction is raised.",
    audience: "both",
    defaults: {
      subject: "Grow-Link Pay — {{period}} payment for {{student_name}}",
      body: "Hello {{recipient_name}},\n\n{{student_name}}'s {{period}} payment of {{amount}} to {{merchant_name}} has been raised on Grow-Link Pay.\nReference: {{reference}}\nStatus: {{status}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: {{period}} payment {{amount}} to {{merchant_name}} ({{reference}}) — {{status}}.",
    },
  },
  {
    value: "pay_payment_authorized",
    label: "Payment authorized",
    description: "The student approved the instruction with their PIN.",
    audience: "both",
    defaults: {
      subject: "Payment authorized — {{reference}}",
      body: "Hello {{recipient_name}},\n\n{{amount}} for {{merchant_name}} ({{period}}) has been authorized.\nReference: {{reference}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: {{amount}} to {{merchant_name}} authorized ({{reference}}).",
    },
  },
  {
    value: "pay_payment_released",
    label: "Funds released",
    description: "The bursary office released the funds to the merchant.",
    audience: "both",
    defaults: {
      subject: "Funds released — {{reference}}",
      body: "Hello {{recipient_name}},\n\n{{amount}} for {{merchant_name}} ({{period}}) has been released.\nReference: {{reference}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: {{amount}} released to {{merchant_name}} ({{reference}}).",
    },
  },
  {
    value: "pay_funder_directed",
    label: "Funder-directed release",
    description: "A funder authorized a payment on the student's behalf.",
    audience: "both",
    defaults: {
      subject: "Funder-directed payment — {{reference}}",
      body: "Hello {{recipient_name}},\n\nThe funder directed {{amount}} for {{merchant_name}} ({{period}}).\nReference: {{reference}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: funder directed {{amount}} to {{merchant_name}} ({{reference}}).",
    },
  },
  {
    value: "pay_qr_confirmed",
    label: "QR checkout confirmed",
    description: "A merchant confirmed a QR payment request at checkout.",
    audience: "both",
    defaults: {
      subject: "Checkout confirmed — {{reference}}",
      body: "Hello {{recipient_name}},\n\n{{merchant_name}} confirmed {{amount}} at checkout.\nReference: {{reference}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: {{merchant_name}} confirmed {{amount}} ({{reference}}).",
    },
  },
  {
    value: "pay_escrow_submitted",
    label: "Escrow account submitted",
    description: "An escrow account was submitted for escrow-agent approval.",
    audience: "finance",
    defaults: {
      subject: "Escrow account awaiting approval — {{escrow_account}}",
      body: "Hello {{recipient_name}},\n\nThe escrow account “{{escrow_account}}” has been submitted for approval and is waiting for an escrow agent to review it.\nStatus: {{status}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: escrow account {{escrow_account}} is awaiting your approval.",
    },
  },
  {
    value: "pay_escrow_decision",
    label: "Escrow approval decision",
    description: "Finance approved or rejected an escrow account.",
    audience: "finance",
    defaults: {
      subject: "Escrow account {{decision}} — {{escrow_account}}",
      body: "Hello {{recipient_name}},\n\nThe escrow account “{{escrow_account}}” was {{decision}}.\n{{notes}}\n\n— Grow-Link Pay",
      sms: "Grow-Link Pay: escrow account {{escrow_account}} was {{decision}}.",
    },
  },
];

export const PAY_TEMPLATE_PLACEHOLDERS = [
  "recipient_name",
  "student_name",
  "merchant_name",
  "amount",
  "period",
  "reference",
  "status",
  "category",
  "escrow_account",
  "decision",
  "notes",
] as const;

export function defaultPayPref(event: PayEventType): PayNotificationPref {
  return {
    event_type: event,
    email: true,
    sms: false,
    in_portal: true,
    email_subject_template: null,
    email_body_template: null,
    sms_body_template: null,
  };
}

/** Replaces {{placeholder}} tokens; unknown tokens are stripped. */
export function renderPayTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => vars[k] ?? "");
}

export function usePayNotificationPrefs(userId: string | null | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["pay-notification-prefs", userId],
    queryFn: async (): Promise<Record<string, PayNotificationPref>> => {
      if (!userId) throw new Error("A user ID is required to load Pay notification preferences.");
      const { data, error } = await supabase
        .from("pay_notification_prefs")
        .select(
          "event_type, email, sms, in_portal, email_subject_template, email_body_template, sms_body_template",
        )
        .eq("user_id", userId);
      if (error) throw error;
      const out: Record<string, PayNotificationPref> = {};
      for (const e of PAY_EVENTS) out[e.value] = defaultPayPref(e.value);
      for (const row of data ?? []) {
        const event = PAY_EVENTS.find((option) => option.value === row.event_type);
        if (!event) throw new Error(`Unexpected Pay notification event: ${row.event_type}`);
        out[event.value] = {
          event_type: event.value,
          email: row.email,
          sms: row.sms,
          in_portal: row.in_portal,
          email_subject_template: row.email_subject_template,
          email_body_template: row.email_body_template,
          sms_body_template: row.sms_body_template,
        };
      }
      return out;
    },
  });
}
