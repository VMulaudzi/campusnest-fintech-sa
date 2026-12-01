/**
 * Shared password rules for sign-up, password reset and forced password change.
 * The backend additionally rejects passwords found in known breach databases.
 */

export const MIN_PASSWORD_LENGTH = 10;

export type PasswordCheck = { label: string; met: boolean };

export type PasswordAssessment = {
  checks: PasswordCheck[];
  /** 0-4 */
  score: number;
  label: "Too weak" | "Weak" | "Fair" | "Strong" | "Very strong";
  /** All required rules satisfied. */
  acceptable: boolean;
  problem: string | null;
};

/** Sequences and shapes that are trivially guessable regardless of length. */
const COMMON = [
  "password",
  "qwerty",
  "123456",
  "abc123",
  "letmein",
  "welcome",
  "admin",
  "growlink",
  "student",
  "iloveyou",
];

export function assessPassword(password: string, context: string[] = []): PasswordAssessment {
  const value = password ?? "";
  const lower = value.toLowerCase();

  const checks: PasswordCheck[] = [
    { label: `At least ${MIN_PASSWORD_LENGTH} characters`, met: value.length >= MIN_PASSWORD_LENGTH },
    { label: "An uppercase and a lowercase letter", met: /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { label: "A number", met: /\d/.test(value) },
    { label: "A symbol (for example ! ? # @)", met: /[^A-Za-z0-9]/.test(value) },
  ];

  const usesCommonWord = COMMON.some((w) => lower.includes(w));
  const repeats = /(.)\1{3,}/.test(value);
  const looksLikeContext = context
    .filter((c) => (c ?? "").trim().length >= 4)
    .some((c) => lower.includes(c.trim().toLowerCase()));

  checks.push({
    label: "Not a common word, your name or your email",
    met: value.length > 0 && !usesCommonWord && !repeats && !looksLikeContext,
  });

  const met = checks.filter((c) => c.met).length;
  const score = value.length === 0 ? 0 : Math.max(0, Math.min(4, met - 1));
  const label = (["Too weak", "Weak", "Fair", "Strong", "Very strong"] as const)[score];
  const failing = checks.find((c) => !c.met);

  return {
    checks,
    score,
    label,
    acceptable: checks.every((c) => c.met),
    problem: failing ? failing.label : null,
  };
}

/** Human-readable message for a rejected password, safe to show in the UI. */
export function passwordRejectionMessage(raw: string): string {
  const m = (raw ?? "").toLowerCase();
  if (m.includes("pwned") || m.includes("breach") || m.includes("weak_password") || m.includes("weak")) {
    return "That password has appeared in a known data breach. Please choose a different one.";
  }
  if (m.includes("short") || m.includes("least")) {
    return `Your password is too short — use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (m.includes("same_password") || m.includes("should be different")) {
    return "Choose a password you haven't used on this account before.";
  }
  return raw;
}
