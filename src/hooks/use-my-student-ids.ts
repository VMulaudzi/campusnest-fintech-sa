import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * The student record id(s) belonging to the person who is signed in.
 *
 * Every student-portal page must scope its queries to these ids. Row-level
 * security alone is not enough on these pages: staff, portfolio admins and
 * verified residence providers are legitimately allowed to read many students'
 * rows, so an unfiltered portal query shows one of those users other people's
 * leases, invoices, maintenance jobs and verification reports. Filtering by
 * these ids keeps the portal strictly first-person for every role, while RLS
 * continues to be the hard boundary for genuine students.
 */
export function useMyStudentIds() {
  const meQ = useQuery({
    queryKey: ["portal-me"],
    queryFn: async () => (await supabase.auth.getUser()).data.user,
  });
  const userId = meQ.data?.id ?? null;
  const email = meQ.data?.email ?? null;

  const idsQ = useQuery({
    queryKey: ["portal-my-student-ids", userId, email],
    enabled: !!userId,
    queryFn: async () => {
      // Only records an admin explicitly linked to this account count.
      // Records uploaded by a university or residence are never auto-matched
      // by email, student number or ID — anyone may apply, and linking is an
      // admin action.
      const linked = await supabase.from("students").select("id").eq("user_id", userId!);
      if (linked.error) throw linked.error;
      return (linked.data ?? []).map((s) => s.id);
    },
  });

  return {
    studentIds: idsQ.data ?? [],
    userId,
    email,
    isLoading: meQ.isLoading || idsQ.isLoading,
    /** True once we know the signed-in person has no student record at all. */
    hasNoStudentRecord: !!userId && !idsQ.isLoading && (idsQ.data ?? []).length === 0,
  };
}
