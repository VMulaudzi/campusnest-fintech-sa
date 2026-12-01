import { supabase } from "@/integrations/supabase/client";

export type ConsentType =
  | "data_sharing"
  | "processing"
  | "share_institution"
  | "id_document"
  | "marketing";

/** Bump whenever the privacy policy or consent wording changes — students re-consent. */
export const CURRENT_CONSENT_VERSION = "2026-10-05";

export const STUDENT_CONSENTS: Array<{ type: ConsentType; label: string; detail: string; required: boolean }> = [
  {
    type: "processing",
    label: "Process my personal information to run my housing and funding",
    detail: "Needed to place you in a residence, manage your lease, maintenance, bus schedules and funding payments.",
    required: true,
  },
  {
    type: "share_institution",
    label: "Share my information with my university, funder and landlord",
    detail: "Only what each needs: your university and funder (e.g. NSFAS) to approve and pay, your landlord to house you, and the bank to release payments.",
    required: true,
  },
  {
    type: "marketing",
    label: "Send me bursary, job and opportunity alerts",
    detail: "Optional. You can switch this off at any time.",
    required: false,
  },
];

export async function recordConsent(
  userId: string,
  consentType: ConsentType,
  opts?: { ip?: string | null; userAgent?: string | null }
) {
  const { error } = await supabase.from("user_consents").insert({
    user_id: userId,
    consent_type: consentType,
    version: CURRENT_CONSENT_VERSION,
    ip_address: opts?.ip ?? null,
    user_agent: opts?.userAgent ?? null,
  });
  if (error) throw error;
}

export async function withdrawConsent(userId: string, consentType: ConsentType) {
  const { error } = await (supabase as any)
    .from("user_consents")
    .update({ withdrawn_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("consent_type", consentType)
    .is("withdrawn_at", null);
  if (error) throw error;
}

export async function hasConsent(userId: string, consentType: ConsentType) {
  const { data, error } = await supabase
    .from("user_consents")
    .select("id")
    .eq("user_id", userId)
    .eq("consent_type", consentType)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

/** Active (not withdrawn) consents for the current policy version. */
export async function activeConsents(userId: string) {
  const { data, error } = await (supabase as any)
    .from("user_consents")
    .select("consent_type, version, consented_at, withdrawn_at")
    .eq("user_id", userId)
    .order("consented_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Array<{ consent_type: ConsentType; version: string; consented_at: string; withdrawn_at: string | null }>;
}

export async function hasCurrentStudentConsent(userId: string) {
  const rows = await activeConsents(userId);
  return STUDENT_CONSENTS.filter((c) => c.required).every((c) =>
    rows.some((r) => r.consent_type === c.type && r.version === CURRENT_CONSENT_VERSION && !r.withdrawn_at),
  );
}
