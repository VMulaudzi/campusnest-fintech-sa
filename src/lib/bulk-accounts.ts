/** Shared types + validators for bulk sign-in provisioning (client-safe). */

export type ProvisionInput = {
  /** Reset the password of accounts that already exist. */
  resetExisting: boolean;
  /** Only provision these record ids; empty means every eligible record. */
  ids?: string[];
  /** Email each newly created account their next steps (default true). */
  sendWelcomeEmail?: boolean;
};

/** Machine-readable reason a record could not be provisioned. */
export type BlockReason = {
  /** Source field on the student / accommodation record. */
  field: string;
  /** Stable code, e.g. EMAIL_MISSING. */
  code: string;
  /** Human-readable explanation of what to fix. */
  message: string;
  /** The offending value, when it is safe and useful to show. */
  value?: string | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Field-level reasons a student record cannot get a sign-in account. */
export function studentBlockReasons(email: string | null | undefined, studentNumber: string | null | undefined): BlockReason[] {
  const reasons: BlockReason[] = [];
  const mail = email?.trim() ?? "";
  if (!mail) {
    reasons.push({ field: "email", code: "EMAIL_MISSING", message: "No email address on the student record — it is the sign-in username." });
  } else if (!EMAIL_RE.test(mail)) {
    reasons.push({ field: "email", code: "EMAIL_INVALID", message: "Email address is not a valid address.", value: mail });
  }
  const num = studentNumber?.trim() ?? "";
  if (!num) {
    reasons.push({ field: "student_number", code: "STUDENT_NUMBER_MISSING", message: "No student number — it is used as the temporary password." });
  } else if (!studentPassword(num)) {
    reasons.push({ field: "student_number", code: "STUDENT_NUMBER_TOO_SHORT", message: "Student number must be at least 6 characters to be used as a password.", value: num });
  }
  return reasons;
}

/** Field-level reasons an accommodation record cannot get a sign-in account. */
export function providerBlockReasons(email: string | null | undefined, phone: string | null | undefined): BlockReason[] {
  const reasons: BlockReason[] = [];
  const mail = email?.trim() ?? "";
  if (!mail) {
    reasons.push({ field: "contact_email", code: "CONTACT_EMAIL_MISSING", message: "No contact email on the residence — it is the sign-in username." });
  } else if (!EMAIL_RE.test(mail)) {
    reasons.push({ field: "contact_email", code: "CONTACT_EMAIL_INVALID", message: "Contact email is not a valid address.", value: mail });
  }
  const tel = phone?.trim() ?? "";
  if (!tel) {
    reasons.push({ field: "contact_phone", code: "CONTACT_PHONE_MISSING", message: "No cell number — it is used as the temporary password." });
  } else if (!phonePassword(tel)) {
    reasons.push({ field: "contact_phone", code: "CONTACT_PHONE_TOO_SHORT", message: "Cell number must contain at least 6 digits.", value: tel });
  }
  return reasons;
}

/** Short one-line summary of the reason codes, for badges and CSV cells. */
export function reasonSummary(reasons: BlockReason[] | undefined): string {
  return (reasons ?? []).map((r) => `${r.field}:${r.code}`).join(" | ");
}

export type ProvisionRow = {
  id: string;
  label: string;
  email: string;
  /** created | linked | password_reset | skipped | error */
  outcome: "created" | "linked" | "password_reset" | "skipped" | "error";
  detail?: string;
  /** Whether the onboarding email went out for this row. */
  emailed?: boolean;
  /** Why the onboarding email could not be sent. */
  emailError?: string;
  /** Field-level reason codes when the record was skipped or errored. */
  reasons?: BlockReason[];
};

export type ProvisionResult = {
  total: number;
  created: number;
  linked: number;
  reset: number;
  skipped: number;
  failed: number;
  /** Onboarding emails successfully sent. */
  emailed: number;
  rows: ProvisionRow[];
  /** Outcome of the run-summary email sent to the admin who ran the job. */
  summaryEmail?: { sent: boolean; to?: string; error?: string };
};

export type CandidateRow = {
  id: string;
  label: string;
  email: string | null;
  /** student number / cell number used as the initial password */
  secret: string | null;
  linked: boolean;
  issue?: string;
  /** Field-level reason codes behind `issue`. */
  reasons?: BlockReason[];
};

export function validateProvisionInput(data: unknown): ProvisionInput {
  const d = (data ?? {}) as Record<string, unknown>;
  const ids = Array.isArray(d.ids) ? d.ids.filter((v): v is string => typeof v === "string") : undefined;
  return {
    resetExisting: d.resetExisting === true,
    ids,
    sendWelcomeEmail: d.sendWelcomeEmail !== false,
  };
}

/** Normalises a phone number into a password-safe string of digits. */
export function phonePassword(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 6 ? digits : null;
}

/** Student numbers are used verbatim, but must satisfy the 6-character minimum. */
export function studentPassword(studentNumber: string | null | undefined): string | null {
  const value = (studentNumber ?? "").trim();
  return value.length >= 6 ? value : null;
}

export type RunLogEntry = {
  id: string;
  kind: "student" | "provider";
  actor_email: string | null;
  reset_existing: boolean;
  send_welcome_email: boolean;
  scope: string;
  total: number;
  created_count: number;
  linked_count: number;
  reset_count: number;
  skipped_count: number;
  failed_count: number;
  emailed_count: number;
  rows: ProvisionRow[];
  created_at: string;
};
