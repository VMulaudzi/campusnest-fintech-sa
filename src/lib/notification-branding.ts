import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type NotificationBranding = {
  id: string;
  sender_name: string;
  sign_off: string;
  logo_url: string | null;
  brand_color: string;
  contact_email: string | null;
  contact_phone: string | null;
  contact_site: string | null;
  email_subject_template: string;
  email_body_template: string;
  whatsapp_body_template: string;
};

export const DEFAULT_BRANDING: NotificationBranding = {
  id: "default",
  sender_name: "CampusNest Maintenance",
  sign_off: "Thanks,\nCampusNest Team",
  logo_url: null,
  brand_color: "#0f766e",
  contact_email: null,
  contact_phone: null,
  contact_site: null,
  email_subject_template: "[Maintenance] {{title}}",
  email_body_template:
    "Hi {{provider_contact}},\n\nYou have been assigned a new maintenance job:\n• {{title}}\n• Ref: {{ref}}\n• Status: {{status}}\n{{notes_block}}\nPlease confirm receipt and share an ETA.\n{{completion_block}}\n{{sign_off}}\n{{contact_block}}",
  whatsapp_body_template:
    "Hi {{provider_contact}},\nYou've been assigned a maintenance job:\n• {{title}}\n• Ref: {{ref}}\n{{notes_line}}\nPlease confirm receipt and share an ETA. Thanks!\n{{completion_block}}— {{sender_name}}",
};

export function useNotificationBranding() {
  return useQuery({
    queryKey: ["notification-branding"],
    staleTime: 60_000,
    queryFn: async (): Promise<NotificationBranding> => {
      const { data, error } = await (supabase as any)
        .from("notification_branding")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as NotificationBranding) ?? DEFAULT_BRANDING;
    },
  });
}

export type TemplateVars = {
  title: string;
  ref: string;
  status: string;
  notes: string;
  provider_name: string;
  provider_contact: string;
  completion_url?: string;
};

export function renderTemplate(tpl: string, branding: NotificationBranding, vars: TemplateVars) {
  const contactBits = [
    branding.contact_email ? `✉ ${branding.contact_email}` : null,
    branding.contact_phone ? `☎ ${branding.contact_phone}` : null,
    branding.contact_site ? `🌐 ${branding.contact_site}` : null,
  ].filter(Boolean);
  const contactBlock = contactBits.length ? contactBits.join("\n") : "";
  const notesBlock = vars.notes ? `\nNotes:\n${vars.notes}\n` : "";
  const notesLine = vars.notes ? `Notes: ${vars.notes}` : "";
  const completionUrl = vars.completion_url ?? "";
  const completionBlock = completionUrl
    ? `\n✅ Tap here to mark the job complete when finished:\n${completionUrl}\n`
    : "";
  const map: Record<string, string> = {
    title: vars.title,
    ref: vars.ref,
    status: vars.status.replaceAll("_", " "),
    notes: vars.notes,
    notes_block: notesBlock,
    notes_line: notesLine,
    provider_name: vars.provider_name,
    provider_contact: vars.provider_contact,
    sender_name: branding.sender_name,
    sign_off: branding.sign_off,
    contact_block: contactBlock,
    brand_color: branding.brand_color,
    logo_url: branding.logo_url ?? "",
    completion_url: completionUrl,
    completion_block: completionBlock,
  };
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (map[k] ?? ""));
}

export const TEMPLATE_TOKENS = [
  "title",
  "ref",
  "status",
  "notes",
  "notes_block",
  "notes_line",
  "provider_name",
  "provider_contact",
  "sender_name",
  "sign_off",
  "contact_block",
  "brand_color",
  "logo_url",
  "completion_url",
  "completion_block",
];

