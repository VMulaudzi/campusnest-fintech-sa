/**
 * Standard closure reasons for maintenance issues. The label is what gets
 * written to the job's audit history, so keep the wording plain and final.
 */
export type CloseReason = {
  value: string;
  label: string;
  hint: string;
};

export const CLOSE_ISSUE_REASONS: CloseReason[] = [
  {
    value: "contractor_solved",
    label: "Contractor solved the problem",
    hint: "A provider or technician fixed it — no invoice needed.",
  },
  {
    value: "staff_solved",
    label: "Staff solved the problem",
    hint: "Landlord, house rep or Grow-Link staff sorted it in-house.",
  },
  {
    value: "student_solved",
    label: "Student or resident sorted it out",
    hint: "The person who reported it fixed it themselves.",
  },
  {
    value: "no_fault",
    label: "No fault found — nothing to fix",
    hint: "Checked and everything works as it should.",
  },
  {
    value: "duplicate",
    label: "Duplicate of another report",
    hint: "The same problem is already logged elsewhere.",
  },
  {
    value: "withdrawn",
    label: "Reporter withdrew the request",
    hint: "No longer needed or wanted.",
  },
  {
    value: "out_of_scope",
    label: "Not our responsibility",
    hint: "Belongs to the municipality, landlord of another building, etc.",
  },
  {
    value: "other",
    label: "Another reason",
    hint: "Say what happened in the note below.",
  },
];

export const OTHER_REASON = "other";

export function closeReasonLabel(value: string): string {
  return CLOSE_ISSUE_REASONS.find((r) => r.value === value)?.label ?? "";
}

/** Explain what went wrong before the reason can be saved. */
export function closeReasonError(value: string, note: string): string | null {
  if (!value) return "Choose why this issue is being closed.";
  if (value === OTHER_REASON && note.trim().length < 5) {
    return "Describe the reason in a few words.";
  }
  return null;
}

/** Text stored against the job. Keeps the chosen reason plus any extra detail. */
export function formatCloseReason(value: string, note: string): string {
  const trimmed = note.trim();
  const label = closeReasonLabel(value);
  if (!label) return trimmed;
  if (value === OTHER_REASON) return trimmed;
  return trimmed ? `${label} — ${trimmed}` : label;
}
