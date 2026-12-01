import { z } from "zod";
import type { AppRole } from "@/lib/rbac";

/** Roles a super admin may hand out through an invitation. */
export const INVITABLE_ROLES = [
  "super_admin",
  "manager",
  "campus_admin",
  "finance_officer",
  "university_staff",
  "accommodation_provider",
  "funder",
  "employer",
] as const satisfies readonly AppRole[];

const createInviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  roles: z.array(z.enum(INVITABLE_ROLES)).min(1, "Pick at least one role"),
  presetKey: z.string().max(40).nullish(),
  note: z.string().max(500).nullish(),
});

export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export function validateCreateInvite(input: unknown): CreateInviteInput {
  return createInviteSchema.parse(input);
}

const inviteIdSchema = z.object({ id: z.string().uuid() });

export function validateInviteId(input: unknown): { id: string } {
  return inviteIdSchema.parse(input);
}
