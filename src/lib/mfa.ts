import { supabase } from "@/integrations/supabase/client";
import { ADMIN_ROLES, type AppRole } from "@/lib/rbac";

/**
 * Two-factor authentication (TOTP) helpers built on the auth provider's
 * native MFA support. Secrets never touch our own database.
 *
 * Policy: every console role (admins, accommodation providers, university and
 * funder staff) must enrol. Students may opt in from their portal settings.
 */

export type MfaFactor = { id: string; status: "verified" | "unverified"; friendlyName?: string };

/**
 * Development toggle: while false, nobody is forced to enrol or to pass a
 * second-factor challenge at sign-in. Enrolment from /security still works.
 */
export const MFA_ENFORCED = false;

export function mfaRequiredForRoles(roles: AppRole[]): boolean {
  if (!MFA_ENFORCED) return false;
  return roles.some((r) => ADMIN_ROLES.includes(r));
}

export async function listFactors(): Promise<MfaFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return [];
  return (data.all ?? []).map((f) => ({
    id: f.id,
    status: f.status as MfaFactor["status"],
    friendlyName: f.friendly_name ?? undefined,
  }));
}

export async function hasVerifiedFactor(): Promise<boolean> {
  return (await listFactors()).some((f) => f.status === "verified");
}

/**
 * "aal1" = signed in with a password only. "aal2" = second factor satisfied.
 * nextLevel tells us whether a challenge is still outstanding.
 */
export async function assuranceLevel(): Promise<{ current: string | null; next: string | null }> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return { current: null, next: null };
  return { current: data.currentLevel, next: data.nextLevel };
}

/** True when the session still owes a second-factor code. */
export async function needsChallenge(): Promise<boolean> {
  if (!MFA_ENFORCED) return false;
  const { current, next } = await assuranceLevel();
  return next === "aal2" && current === "aal1";
}

export async function startEnrolment(friendlyName = "Authenticator app") {
  // Re-enrolling with the same name fails, so clear any abandoned attempt first.
  for (const f of await listFactors()) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `${friendlyName} ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) throw new Error(error?.message ?? "Could not start two-factor setup.");
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
}

export async function verifyCode(factorId: string, code: string) {
  const clean = code.replace(/\s/g, "");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
  if (error) throw new Error(friendlyCodeError(error.message));
}

/** Satisfies an outstanding challenge for the currently verified factor. */
export async function verifyExistingFactor(code: string) {
  const factors = await listFactors();
  const verified = factors.find((f) => f.status === "verified");
  if (!verified) throw new Error("No authenticator app is registered on this account.");
  await verifyCode(verified.id, code);
}

export async function removeAllFactors() {
  for (const f of await listFactors()) await supabase.auth.mfa.unenroll({ factorId: f.id });
}

function friendlyCodeError(raw: string) {
  const m = (raw ?? "").toLowerCase();
  if (m.includes("invalid") || m.includes("incorrect")) {
    return "That code isn't right. Check your authenticator app and try the newest 6-digit code.";
  }
  if (m.includes("expired")) return "That code expired. Enter the current code from your app.";
  return raw;
}
