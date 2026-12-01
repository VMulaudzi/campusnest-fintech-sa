import { supabase } from "@/integrations/supabase/client";

/**
 * Client helpers around the database-side sign-in throttle.
 * The database owns the counting so a refreshed browser can't reset it.
 */

export type LockoutState = { locked: boolean; failures: number; retryAfter: Date | null };

export async function getLockoutState(email: string): Promise<LockoutState> {
  const clean = (email ?? "").trim();
  if (!clean) return { locked: false, failures: 0, retryAfter: null };
  const { data, error } = await supabase.rpc("login_attempt_status", { _email: clean });
  if (error) return { locked: false, failures: 0, retryAfter: null };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { locked: false, failures: 0, retryAfter: null };
  return {
    locked: Boolean(row.locked),
    failures: Number(row.failures ?? 0),
    retryAfter: row.retry_after ? new Date(row.retry_after) : null,
  };
}

export async function recordLoginAttempt(email: string, succeeded: boolean, reason?: string) {
  try {
    await supabase.rpc("record_login_attempt", {
      _email: (email ?? "").trim(),
      _succeeded: succeeded,
      _reason: reason ?? undefined,
      _user_agent: typeof navigator === "undefined" ? undefined : navigator.userAgent,
    });
  } catch {
    // Never let telemetry break a sign-in.
  }
}

export function lockoutMessage(state: LockoutState): string {
  if (!state.locked) return "";
  const mins = state.retryAfter
    ? Math.max(1, Math.ceil((state.retryAfter.getTime() - Date.now()) / 60000))
    : 15;
  return `Too many failed sign-in attempts. For your security this account is locked for about ${mins} minute${mins === 1 ? "" : "s"}. You can reset your password in the meantime.`;
}

/** Remaining attempts before a lockout, for a gentle warning after a failure. */
export function attemptsLeft(state: LockoutState, max = 5) {
  return Math.max(0, max - state.failures);
}
