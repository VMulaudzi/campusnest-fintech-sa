/**
 * Environment toggle for email verification.
 *
 * Set VITE_REQUIRE_EMAIL_VERIFICATION in the project env:
 *   "true"  → sign-ups must confirm their email before signing in
 *   "false" → sign-ups are usable immediately (testing mode, current default)
 *
 * Note: this drives the app's copy and flow. The backend auth setting
 * (auto-confirm) must match — it is currently set to auto-confirm ON,
 * i.e. verification disabled.
 */
const raw = String(import.meta.env.VITE_REQUIRE_EMAIL_VERIFICATION ?? "false")
  .trim()
  .toLowerCase();

export const REQUIRE_EMAIL_VERIFICATION = raw === "true" || raw === "1" || raw === "on";

/** Message shown after sign-up, depending on the toggle. */
export function signupSuccessMessage(needsConfirm: boolean): string {
  return needsConfirm && REQUIRE_EMAIL_VERIFICATION
    ? "Account created — check your email to confirm, then sign in."
    : "Account created — you can sign in right away.";
}
