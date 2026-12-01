import { supabase } from "@/integrations/supabase/client";

export type ExistingPlacement = {
  allocationId: string;
  accommodationId: string | null;
  accommodationName: string;
  roomNumber: string | null;
  leaseStart: string;
  leaseEnd: string;
};

type AllocRow = {
  id: string;
  lease_start: string;
  lease_end: string;
  rooms: {
    room_number: string | null;
    accommodation_id: string | null;
    accommodations: { name: string | null } | null;
  } | null;
};

/**
 * Any live placement this student already holds anywhere on the platform.
 * A student may only be housed in one residence at a time, so an active or
 * pending allocation in a different residence is a conflict — not a warning.
 */
export async function findExistingPlacement(
  studentId: string,
  excludeAllocationId?: string | null,
): Promise<ExistingPlacement | null> {
  const { data, error } = await supabase
    .from("allocations")
    .select("id, lease_start, lease_end, rooms(room_number, accommodation_id, accommodations(name))")
    .eq("student_id", studentId)
    .in("status", ["pending", "active"]);
  if (error) throw new Error(error.message);

  const rows = ((data ?? []) as unknown as AllocRow[]).filter((r) => r.id !== excludeAllocationId);
  const row = rows[0];
  if (!row) return null;
  return {
    allocationId: row.id,
    accommodationId: row.rooms?.accommodation_id ?? null,
    accommodationName: row.rooms?.accommodations?.name ?? "another residence",
    roomNumber: row.rooms?.room_number ?? null,
    leaseStart: row.lease_start,
    leaseEnd: row.lease_end,
  };
}

/** University that is responsible for placing this student, if any. */
async function studentUniversityId(studentId: string): Promise<string | null> {
  const { data } = await supabase
    .from("students")
    .select("campuses(university_id)")
    .eq("id", studentId)
    .maybeSingle();
  const campus = (data as unknown as { campuses?: { university_id?: string | null } | null })?.campuses;
  return campus?.university_id ?? null;
}

/**
 * Records a placement conflict for administrator resolution. Where a
 * university is responsible for placement, the housing official of that
 * institution must approve before the move can go ahead.
 */
export async function raisePlacementConflict(args: {
  studentId: string;
  existing: ExistingPlacement;
  requestedAccommodationId?: string | null;
  requestedRoomId?: string | null;
  reason: string;
}) {
  const [{ data: userRes }, universityId] = await Promise.all([
    supabase.auth.getUser(),
    studentUniversityId(args.studentId),
  ]);

  // Don't stack duplicates: one open conflict per student is enough.
  const { data: open } = await supabase
    .from("allocation_conflicts")
    .select("id")
    .eq("student_id", args.studentId)
    .eq("status", "open")
    .limit(1);
  if (open && open.length > 0) return open[0].id as string;

  const { data, error } = await supabase
    .from("allocation_conflicts")
    .insert({
      student_id: args.studentId,
      existing_allocation_id: args.existing.allocationId,
      existing_accommodation_id: args.existing.accommodationId,
      requested_accommodation_id: args.requestedAccommodationId ?? null,
      requested_room_id: args.requestedRoomId ?? null,
      university_id: universityId,
      requires_university_approval: !!universityId,
      reason: args.reason,
      raised_by: userRes.user?.id ?? null,
      raised_by_email: userRes.user?.email ?? null,
    } as never)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { id: string } | null)?.id ?? null;
}

export function placementConflictMessage(existing: ExistingPlacement, universityPending: boolean) {
  return [
    `This student is already placed at ${existing.accommodationName}`,
    existing.roomNumber ? ` (room ${existing.roomNumber})` : "",
    ` until ${existing.leaseEnd}. A placement conflict has been raised for the administrator to resolve`,
    universityPending ? " and the university Student Housing official to approve." : ".",
  ].join("");
}
