import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

/** How much of a provider's portfolio a team member may touch. */
export type ProviderAccessLevel = "view" | "operations" | "full";

export const ACCESS_LEVEL_LABELS: Record<ProviderAccessLevel, string> = {
  view: "View only",
  operations: "Operations",
  full: "Full access",
};

export const ACCESS_LEVEL_HINTS: Record<ProviderAccessLevel, string> = {
  view: "Can read residences, students, applications, allocations and maintenance. Cannot change anything.",
  operations:
    "Everything in view only, plus approving applications, allocating rooms, messaging students and running maintenance.",
  full: "Everything in operations, plus invoices, budgets, reconciliation and provider billing.",
};

export const ACCESS_LEVELS: ProviderAccessLevel[] = ["view", "operations", "full"];

export type TeamMemberStatus = "invited" | "active" | "revoked";

export type ProviderTeamMember = {
  id: string;
  owner_user_id: string;
  member_user_id: string | null;
  email: string;
  full_name: string | null;
  access_level: ProviderAccessLevel;
  status: TeamMemberStatus;
  accepted_at: string | null;
  created_at: string;
};

/* ---------------------------------------------------------------- validators */

const emailSchema = z.string().trim().email("Enter a valid email address");

export const inviteTeamMemberSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().max(120).nullish(),
  accessLevel: z.enum(["view", "operations", "full"]),
  note: z.string().trim().max(500).nullish(),
});
export type InviteTeamMemberInput = z.infer<typeof inviteTeamMemberSchema>;
export function validateInviteTeamMember(input: unknown): InviteTeamMemberInput {
  return inviteTeamMemberSchema.parse(input);
}

export const createTeamMemberSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().max(120).nullish(),
  accessLevel: z.enum(["view", "operations", "full"]),
  password: z
    .string()
    .min(8, "Temporary password must be at least 8 characters")
    .max(72, "Temporary password is too long"),
});
export type CreateTeamMemberInput = z.infer<typeof createTeamMemberSchema>;
export function validateCreateTeamMember(input: unknown): CreateTeamMemberInput {
  return createTeamMemberSchema.parse(input);
}

/** Readable temporary password suggestion for direct-created team logins. */
export function suggestTempPassword(): string {
  const words = ["Campus", "Residence", "Bursary", "Portal", "Nexus", "Lease", "Keys", "Roster"];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `${pick()}-${pick()}-${digits}`;
}

/* ------------------------------------------------------------------- reads */

/**
 * The signed-in account's place in a provider team.
 * `owner` means they are a main provider (or portfolio admin) in their own right.
 */
export type MyProviderAccess = {
  isTeamMember: boolean;
  level: ProviderAccessLevel | null;
  ownerUserId: string | null;
  /** True when this account may only read provider data. */
  readOnly: boolean;
};

export async function fetchMyProviderAccess(): Promise<MyProviderAccess> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  const none: MyProviderAccess = {
    isTeamMember: false,
    level: null,
    ownerUserId: null,
    readOnly: false,
  };
  if (!uid) return none;
  const { data } = await supabase
    .from("provider_team_members")
    .select("owner_user_id, access_level")
    .eq("member_user_id", uid)
    .eq("status", "active")
    .maybeSingle();
  if (!data) return none;
  const level = data.access_level as ProviderAccessLevel;
  return {
    isTeamMember: true,
    level,
    ownerUserId: data.owner_user_id as string,
    readOnly: level === "view",
  };
}

export function useMyProviderAccess() {
  return useQuery({
    queryKey: ["my-provider-access"],
    staleTime: 60_000,
    queryFn: fetchMyProviderAccess,
  });
}

/** Team members belonging to the signed-in main provider. */
export function useMyProviderTeam() {
  return useQuery({
    queryKey: ["provider-team"],
    queryFn: async (): Promise<ProviderTeamMember[]> => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return [];
      const { data, error } = await supabase
        .from("provider_team_members")
        .select(
          "id, owner_user_id, member_user_id, email, full_name, access_level, status, accepted_at, created_at",
        )
        .eq("owner_user_id", uid)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ProviderTeamMember[];
    },
  });
}
