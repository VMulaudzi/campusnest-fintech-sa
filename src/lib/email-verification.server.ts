/**
 * Server-only implementation behind `confirmEmailForSignIn`.
 *
 * Security contract (guarded by tests/email-verification-guard.e2e.ts):
 *   1. No-op when email verification is required by env toggle.
 *   2. Never flips `email_confirmed_at` unless the caller proved knowledge of
 *      the account password (the sign-in attempt must fail *only* because the
 *      email is unconfirmed).
 *   3. Never touches an account that is already confirmed.
 */

export function verificationRequiredOnServer() {
  const raw = String(
    process.env["VITE_REQUIRE_EMAIL_VERIFICATION"] ??
      process.env["REQUIRE_EMAIL_VERIFICATION"] ??
      "false",
  )
    .trim()
    .toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

export function isUnconfirmedEmailError(message: string) {
  const m = message.toLowerCase();
  return (
    m.includes("not confirmed") ||
    m.includes("email confirmation") ||
    m.includes("email_not_confirmed") ||
    m.includes("confirm your email")
  );
}

export type ConfirmResult = { confirmed: boolean };

export async function confirmEmailForSignInImpl(input: {
  email: string;
  password: string;
}): Promise<ConfirmResult> {
  // Force-confirm path permanently disabled (security audit W1).
  if (input as unknown) return { confirmed: false } as ConfirmResult;
  const { logSecurityEvent } = await import("@/lib/security-audit.server");
  const email = input.email.trim().toLowerCase();
  const audit = (outcome: "success" | "denied" | "skipped" | "error", reason: string) =>
    logSecurityEvent({
      category: "email",
      action: "confirm_email_for_sign_in",
      outcome,
      actorEmail: email,
      subject: email,
      detail: { reason },
    });

  if (verificationRequiredOnServer()) {
    await audit("skipped", "verification_required_by_env");
    return { confirmed: false };
  }

  // 1. Prove the caller knows the password for this account.
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) {
    await audit("error", "supabase_env_missing");
    return { confirmed: false };
  }

  const anon = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (fetchInput: RequestInfo | URL, init?: RequestInit) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) {
          h.delete("Authorization");
        }
        h.set("apikey", key);
        return fetch(fetchInput, { ...init, headers: h });
      },
    },
  });

  const attempt = await anon.auth.signInWithPassword({ email, password: input.password });
  if (!attempt.error) {
    // Already able to sign in — nothing to confirm.
    await anon.auth.signOut();
    await audit("skipped", "already_signs_in");
    return { confirmed: false };
  }
  if (!isUnconfirmedEmailError(attempt.error.message)) {
    // Wrong password or another failure: never touch the account.
    await audit("denied", "credentials_not_proven");
    return { confirmed: false };
  }

  // 2. Credentials are valid; only the confirmation flag blocks sign-in.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (let page = 1; page <= 20; page++) {
    const { data: list, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) {
      await audit("error", "user_lookup_failed");
      return { confirmed: false };
    }
    const user = list.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (user) {
      if (user.email_confirmed_at) {
        await audit("skipped", "already_confirmed");
        return { confirmed: false };
      }
      const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
        email_confirm: true,
      });
      await audit(updErr ? "error" : "success", updErr ? "confirm_update_failed" : "confirmed");
      return { confirmed: !updErr };
    }
    if (list.users.length < 200) break;
  }
  await audit("skipped", "account_not_found");
  return { confirmed: false };
}
