export type ApplicationStatusEmailInput = {
  applicationId: string;
  status: string;
  reason?: string;
  notes?: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NOTIFIABLE_STATUSES = [
  "submitted",
  "under_review",
  "approved",
  "room_allocated",
  "waitlisted",
  "rejected",
  "withdrawn",
] as const;

export function validateApplicationStatusEmail(
  input: ApplicationStatusEmailInput,
): ApplicationStatusEmailInput {
  const applicationId = String(input?.applicationId ?? "").trim();
  const status = String(input?.status ?? "").trim();
  if (!UUID_RE.test(applicationId)) throw new Error("Invalid application reference.");
  if (!(NOTIFIABLE_STATUSES as readonly string[]).includes(status)) {
    throw new Error("Unsupported application status.");
  }
  return {
    applicationId,
    status,
    reason: input.reason ? String(input.reason).slice(0, 500) : undefined,
    notes: input.notes ? String(input.notes).slice(0, 2000) : undefined,
  };
}
