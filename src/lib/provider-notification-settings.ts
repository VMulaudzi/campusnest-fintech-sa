/**
 * Per-provider (residence owner) customisation of the maintenance referral
 * notifications: wording templates + preferred channels.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { renderProviderTemplateText } from "@/lib/provider-notification-content";

export type NotifyChannel = "email" | "whatsapp";

export type ProviderNotificationSettings = {
  sender_name: string | null;
  sign_off: string | null;
  email_subject_template: string | null;
  email_body_template: string | null;
  whatsapp_body_template: string | null;
  channels: NotifyChannel[];
};

export const DEFAULT_PROVIDER_NOTIFICATION_SETTINGS: ProviderNotificationSettings = {
  sender_name: null,
  sign_off: null,
  email_subject_template: null,
  email_body_template: null,
  whatsapp_body_template: null,
  channels: ["email", "whatsapp"],
};

export const SAMPLE_EMAIL_SUBJECT = "[{{priority}}] Maintenance job — {{title}} (due {{due_at}})";
export const SAMPLE_EMAIL_BODY = [
  "Hi {{provider_contact}},",
  "",
  "A maintenance job at {{building}} has been referred to you.",
  "",
  "• Reference: {{reference}}",
  "• Job: {{title}}",
  "• Category: {{category}}",
  "• Priority: {{priority}}",
  "• Room / area: {{room_or_area}}",
  "• Reported by: {{reporter_name}}",
  "• Due by: {{due_at}}",
  "",
  "{{description}}",
  "{{notes}}",
  "Accept the job and update its status here: {{completion_url}}",
  "",
  "{{sign_off}}",
].join("\n");
export const SAMPLE_WHATSAPP_BODY = [
  "Hi {{provider_contact}}, new job at {{building}}.",
  "• {{title}} ({{category}}, {{priority}})",
  "• Ref: {{reference}} · Room/area: {{room_or_area}}",
  "• Due by: {{due_at}}",
  "{{notes}}",
  "Accept & update: {{completion_url}}",
  "— {{sender_name}}",
].join("\n");

export const TEMPLATE_PLACEHOLDERS = [
  "provider_name",
  "provider_contact",
  "reference",
  "title",
  "description",
  "category",
  "priority",
  "status",
  "building",
  "room_or_area",
  "reporter_name",
  "due_at",
  "logged_at",
  "notes",
  "completion_url",
  "sender_name",
  "sign_off",
] as const;

export type ProviderTemplateVars = Record<(typeof TEMPLATE_PLACEHOLDERS)[number], string>;

/** Replaces {{placeholder}} tokens; unknown tokens are stripped. */
export function renderProviderTemplate(tpl: string, vars: ProviderTemplateVars): string {
  return renderProviderTemplateText(tpl, vars as Record<string, string>);
}

export function normaliseChannels(raw: unknown): NotifyChannel[] {
  const list = Array.isArray(raw) ? raw : [];
  const out = list.filter((c): c is NotifyChannel => c === "email" || c === "whatsapp");
  return out.length ? out : ["email", "whatsapp"];
}

export function useProviderNotificationSettings(userId: string | null | undefined) {
  return useQuery({
    enabled: !!userId,
    queryKey: ["provider-notification-settings", userId],
    queryFn: async (): Promise<ProviderNotificationSettings> => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("provider_notification_settings")
        .select(
          "sender_name, sign_off, email_subject_template, email_body_template, whatsapp_body_template, channels",
        )
        .eq("owner_user_id", userId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return DEFAULT_PROVIDER_NOTIFICATION_SETTINGS;
      return {
        ...(data as ProviderNotificationSettings),
        channels: normaliseChannels(data.channels),
      };
    },
  });
}
