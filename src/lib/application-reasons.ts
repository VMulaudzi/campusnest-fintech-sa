/**
 * Structured decision reasons for application status changes.
 * Mirrors public.application_reason_allowed() in the database — keep both in sync.
 */

export type ReasonStatus = "rejected" | "withdrawn" | "waitlisted";

export type ReasonOption = {
  code: string;
  label: string;
  description: string;
};

export const REASON_OPTIONS: Record<ReasonStatus, ReasonOption[]> = {
  rejected: [
    { code: "incomplete_documents", label: "Incomplete documents", description: "Required ID, proof of registration or lease documents were missing or unreadable." },
    { code: "fails_eligibility", label: "Fails eligibility criteria", description: "Applicant does not meet the residence or campus eligibility rules." },
    { code: "no_room_available", label: "No suitable room available", description: "No bed matching the request exists for the academic year." },
    { code: "duplicate_application", label: "Duplicate application", description: "Another application already exists for this student and year." },
    { code: "misconduct_history", label: "Conduct history", description: "Prior residence conduct or damages record prevents placement." },
    { code: "outstanding_balance", label: "Outstanding balance", description: "Unsettled residence account from a previous period." },
    { code: "other", label: "Other (describe)", description: "Anything not covered above — a written explanation is required." },
  ],
  withdrawn: [
    { code: "student_withdrew", label: "Student withdrew", description: "The applicant asked to cancel their housing application." },
    { code: "accepted_other_accommodation", label: "Accepted other accommodation", description: "Applicant secured housing elsewhere." },
    { code: "deferred_studies", label: "Deferred or ended studies", description: "Applicant deferred, transferred or is no longer studying." },
    { code: "funding_lapsed", label: "Funding lapsed", description: "Bursary, NSFAS or self-funding fell away." },
    { code: "no_longer_registered", label: "No longer registered", description: "University registration could not be confirmed." },
    { code: "other", label: "Other (describe)", description: "Anything not covered above — a written explanation is required." },
  ],
  waitlisted: [
    { code: "no_room_available", label: "No suitable room available", description: "Waiting for a bed of the requested type to free up." },
    { code: "awaiting_documents", label: "Awaiting documents", description: "Holding placement until outstanding documents are supplied." },
    { code: "awaiting_funding_confirmation", label: "Awaiting funding confirmation", description: "Holding placement until the funder or payer confirms." },
    { code: "pending_eligibility_review", label: "Pending eligibility review", description: "University staff still verifying eligibility." },
    { code: "other", label: "Other (describe)", description: "Anything not covered above — a written explanation is required." },
  ],
};

export const REASON_REQUIRED_STATUSES: ReasonStatus[] = ["rejected", "withdrawn", "waitlisted"];

export function reasonRequired(status: string): status is ReasonStatus {
  return (REASON_REQUIRED_STATUSES as string[]).includes(status);
}

/** All known reason codes across statuses, for display of historical events. */
export const REASON_LABELS: Record<string, string> = Object.values(REASON_OPTIONS)
  .flat()
  .reduce<Record<string, string>>((acc, o) => {
    acc[o.code] = o.code === "other" ? "Other" : o.label;
    return acc;
  }, {});

export function reasonLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  return REASON_LABELS[code] ?? code.replaceAll("_", " ");
}

/** Human-readable reason for emails / exports: "Label — detail". */
export function formatReason(code: string | null | undefined, detail?: string | null): string | null {
  const label = reasonLabel(code);
  if (!label) return detail?.trim() || null;
  const d = detail?.trim();
  return d ? `${label} — ${d}` : label;
}

/** Client-side mirror of the database validation. Returns an error message or null. */
export function validateReason(status: string, code: string, detail: string): string | null {
  if (!reasonRequired(status)) return null;
  if (!code) return "Pick a reason for this decision.";
  if (!REASON_OPTIONS[status].some((o) => o.code === code)) return "That reason is not valid for this decision.";
  if (code === "other" && detail.trim().length < 5) return "Describe the reason (at least 5 characters).";
  if (detail.trim().length > 500) return "Keep the explanation under 500 characters.";
  return null;
}
