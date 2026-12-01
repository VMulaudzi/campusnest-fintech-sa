import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/rbac";

export type PartnerKind = "accommodation_provider" | "funder";
export type PartnerVerificationStatus =
  | "pending"
  | "under_review"
  | "more_info"
  | "approved"
  | "rejected";

export const PARTNER_KIND_LABELS: Record<PartnerKind, string> = {
  accommodation_provider: "Accommodation provider",
  funder: "Bursary funder",
};

export const VERIFICATION_STATUS_LABELS: Record<PartnerVerificationStatus, string> = {
  pending: "Awaiting review",
  under_review: "Under review",
  more_info: "More information needed",
  approved: "Approved",
  rejected: "Declined",
};

export type PartnerVerification = {
  id: string;
  user_id: string;
  partner_kind: PartnerKind;
  organization_name: string;
  registration_number: string | null;
  tax_number: string | null;
  years_operating: number | null;
  website: string | null;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  physical_address: string | null;
  province: string | null;
  properties_count: number | null;
  total_rooms: number | null;
  fund_size: number | null;
  focus_areas: string | null;
  declaration_accepted: boolean;
  status: PartnerVerificationStatus;
  reviewer_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
};

/** Roles that must pass an eligibility check before the console opens. */
export const GATED_PARTNER_ROLES: AppRole[] = ["accommodation_provider", "funder"];

/** Which verification a set of roles needs, if any. Providers take precedence. */
export function partnerKindForRoles(roles: AppRole[]): PartnerKind | null {
  if (roles.includes("accommodation_provider")) return "accommodation_provider";
  if (roles.includes("funder")) return "funder";
  return null;
}

/** The signed-in user's verification record for a given partner kind. */
export async function fetchMyVerification(
  kind: PartnerKind,
): Promise<PartnerVerification | null> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) return null;
  const { data } = await supabase
    .from("partner_verifications")
    .select("*")
    .eq("user_id", uid)
    .eq("partner_kind", kind)
    .maybeSingle();
  return (data as PartnerVerification | null) ?? null;
}

/**
 * True when the user may enter the console: non-partners and super admins
 * always pass; partners pass only once their verification is approved.
 */
export async function partnerIsVerified(userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("partner_is_verified", { _user_id: userId });
  if (error) return false;
  return data === true;
}
