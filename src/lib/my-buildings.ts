import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyRoles } from "@/lib/rbac";


export type MyBuilding = {
  id: string;
  name: string;
  address: string | null;
  total_rooms: number | null;
  accreditation_status: string | null;
  /**
   * Account that owns the residence. Storage/RLS write access is granted on
   * ownership only — an email-matched residence is readable but NOT writable.
   */
  owner_user_id?: string | null;
  /** Residence contact email — a landlord can be linked by this instead of ownership. */
  contact_email?: string | null;
  campus?: { name: string | null; university: { name: string | null } | null } | null;
};


export type MyBuildingsResult = {
  /** Buildings this account may operate. */
  buildings: MyBuilding[];
  /** True for portfolio-wide roles (super admin / manager / campus admin). */
  seesAll: boolean;
  /** Building portal this account should land on by default (admin-configurable). */
  defaultBuildingId: string | null;
  /** Everything the on-page troubleshooting panel needs to explain access. */
  diagnostics: {
    userId: string | null;
    email: string | null;
    roles: string[];
    /** Roles that unlock the residence dashboard at all. */
    hasResidenceRole: boolean;
    /** Residences matched because owner_user_id equals this account. */
    ownedCount: number;
    /** Residences matched only because contact_email equals this account's email. */
    emailMatchedCount: number;
    /** Total residences in the portfolio (visible to this account's read policy). */
    totalVisible: number;
  };
};

const PORTFOLIO_ROLES = ["super_admin", "manager", "campus_admin"];

/**
 * Buildings the signed-in account manages.
 * Providers are strictly scoped to residences they own; portfolio roles see everything.
 */
export function useMyBuildings() {
  const qc = useQueryClient();

  // Live refresh: any change to ownership, roles or default portal re-runs the
  // buildings query, so the troubleshooting panel and building list stay current
  // without a page reload or a manual re-check.
  useEffect(() => {
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ["my-buildings"] });
    };
    const channel = supabase
      .channel("my-buildings-access")
      .on("postgres_changes", { event: "*", schema: "public", table: "accommodations" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "user_roles" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc]);

  return useQuery({
    queryKey: ["my-buildings"],
    staleTime: 15_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<MyBuildingsResult> => {

      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id ?? null;
      const email = userRes.user?.email ?? null;
      const empty = (roles: string[] = []): MyBuildingsResult => ({
        buildings: [],
        seesAll: false,
        defaultBuildingId: null,
        diagnostics: {
          userId: uid,
          email,
          roles,
          hasResidenceRole: false,
          ownedCount: 0,
          emailMatchedCount: 0,
          totalVisible: 0,
        },
      });
      if (!uid) return empty();
      const roles = await fetchMyRoles();
      const seesAll = roles.some((r) => PORTFOLIO_ROLES.includes(r));
      // Student Housing staff are the landlord of their university's own residences.
      let housingUniversityId: string | null = null;
      if (!seesAll && roles.includes("university_staff")) {
        const { data: asg } = await supabase
          .from("staff_university_assignments")
          .select("university_id, departments")
          .eq("user_id", uid);
        const row = (asg ?? []).find((a) => {
          const d = (a as { departments: string[] | null }).departments;
          return !d || d.length === 0 || d.includes("housing");
        }) as { university_id: string } | undefined;
        housingUniversityId = row?.university_id ?? null;
      }
      const hasResidenceRole = seesAll || roles.includes("accommodation_provider") || !!housingUniversityId;
      const { data: prof } = await supabase
        .from("profiles")
        .select("default_building_id")
        .eq("id", uid)
        .maybeSingle();
      const defaultBuildingId = (prof?.default_building_id as string | null | undefined) ?? null;
      const cols =
        "id, name, address, total_rooms, accreditation_status, owner_user_id, contact_email, campus:campuses(name, university:universities(name))";

      const { count: totalVisible } = await supabase
        .from("accommodations")
        .select("id", { count: "exact", head: true });

      if (seesAll) {
        const { data, error } = await supabase.from("accommodations").select(cols).order("name");
        if (error) throw error;
        const rows = (data ?? []) as unknown as (MyBuilding & { owner_user_id: string | null })[];
        return {
          buildings: rows,
          seesAll,
          defaultBuildingId,
          diagnostics: {
            userId: uid,
            email,
            roles,
            hasResidenceRole,
            ownedCount: rows.filter((b) => b.owner_user_id === uid).length,
            emailMatchedCount: 0,
            totalVisible: totalVisible ?? rows.length,
          },
        };
      }
      // Providers: residences they own, listed under their contact email, or
      // owned by a landlord whose team they actively belong to (Res Manager etc.).
      const { data: teamRows } = await supabase
        .from("provider_team_members")
        .select("owner_user_id")
        .eq("member_user_id", uid)
        .eq("status", "active");
      const teamOwnerIds = [
        ...new Set((teamRows ?? []).map((t) => t.owner_user_id as string)),
      ];
      const filters = [`owner_user_id.eq.${uid}`];
      if (email) filters.push(`contact_email.eq.${email}`);
      for (const ownerId of teamOwnerIds) filters.push(`owner_user_id.eq.${ownerId}`);
      if (housingUniversityId) filters.push(`and(ownership.eq.university,owner_university_id.eq.${housingUniversityId})`);
      const { data, error } = await supabase
        .from("accommodations")
        .select(cols)
        .or(filters.join(","))
        .order("name");
      if (error) throw error;
      const rows = (data ?? []) as unknown as (MyBuilding & { owner_user_id: string | null })[];
      const ownedCount = rows.filter((b) => b.owner_user_id === uid).length;
      return {
        buildings: rows,
        seesAll,
        defaultBuildingId,
        diagnostics: {
          userId: uid,
          email,
          roles,
          hasResidenceRole,
          ownedCount,
          emailMatchedCount: rows.length - ownedCount,
          totalVisible: totalVisible ?? 0,
        },
      };
    },
  });
}
