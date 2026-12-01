import { supabase } from "@/integrations/supabase/client";

export type AllocationDraft = {
  roomId: string;
  bedLabel?: string | null;
  leaseStart: string;
  leaseEnd: string;
  studentId?: string | null;
  /** Existing allocation id to ignore when editing. */
  excludeId?: string | null;
};

const ACTIVE = ["pending", "active"] as const;

export function validateLeaseDates(start: string, end: string) {
  if (!start) throw new Error("Set a lease start date");
  if (!end) throw new Error("Set a lease end date");
  if (end < start) throw new Error("Lease end date must be after the lease start date");
}

/**
 * Re-checks room/bed availability against the database immediately before an
 * insert, so two admins acting at once cannot allocate the same room or bed
 * for overlapping lease periods. The DB trigger is the final guard; this gives
 * a readable message instead of a raw Postgres exception.
 */
export async function assertNoDoubleBooking(draft: AllocationDraft) {
  const { roomId, bedLabel, leaseStart, leaseEnd, studentId, excludeId } = draft;
  validateLeaseDates(leaseStart, leaseEnd);

  const { data: room, error: roomErr } = await supabase
    .from("rooms")
    .select("id, room_number, capacity")
    .eq("id", roomId)
    .maybeSingle();
  if (roomErr) throw new Error(roomErr.message);
  if (!room) throw new Error("Room not found");

  if (room.capacity > 1 && !bedLabel) {
    throw new Error(`Room ${room.room_number} is shared — pick a bed (A/B/…) so two students never share the same bed.`);
  }

  const { data: overlapping, error } = await supabase
    .from("allocations")
    .select("id, bed_label, student_id, lease_start, lease_end")
    .eq("room_id", roomId)
    .in("status", ACTIVE as unknown as ("pending" | "active")[])
    .lte("lease_start", leaseEnd)
    .gte("lease_end", leaseStart);
  if (error) throw new Error(error.message);

  const clashes = (overlapping ?? []).filter((a) => a.id !== excludeId);

  if (studentId && clashes.some((a) => a.student_id === studentId)) {
    throw new Error("This student already has an allocation in this room for that lease period.");
  }

  if (bedLabel) {
    const bedClash = clashes.find((a) => a.bed_label === bedLabel);
    if (bedClash) {
      throw new Error(
        `Bed ${bedLabel} in room ${room.room_number} is already allocated from ${bedClash.lease_start} to ${bedClash.lease_end}. Pick another bed or change the lease dates.`,
      );
    }
  }

  if (clashes.length >= room.capacity) {
    throw new Error(
      `Room ${room.room_number} is fully booked for ${leaseStart} → ${leaseEnd} (capacity ${room.capacity}). Pick another room or change the lease dates.`,
    );
  }
}

/**
 * Guards a student having two live leases. A live allocation in ANY other
 * residence on the platform blocks the new placement and raises a conflict
 * for the administrator (and the university housing official where the
 * institution places the student).
 */
export async function assertStudentNotDoubleAllocated(
  studentId: string,
  leaseStart: string,
  leaseEnd: string,
  excludeId?: string | null,
  requested?: { accommodationId?: string | null; roomId?: string | null },
) {
  const { findExistingPlacement, raisePlacementConflict, placementConflictMessage } =
    await import("@/lib/placement-conflicts");

  const existing = await findExistingPlacement(studentId, excludeId);
  if (existing) {
    let requestedAccommodationId = requested?.accommodationId ?? null;
    if (!requestedAccommodationId && requested?.roomId) {
      const { data: r } = await supabase
        .from("rooms")
        .select("accommodation_id")
        .eq("id", requested.roomId)
        .maybeSingle();
      requestedAccommodationId = r?.accommodation_id ?? null;
    }
    const sameResidence =
      !!requestedAccommodationId && requestedAccommodationId === existing.accommodationId;
    const overlaps = existing.leaseStart <= leaseEnd && existing.leaseEnd >= leaseStart;


    if (!sameResidence) {
      let universityPending = false;
      try {
        await raisePlacementConflict({
          studentId,
          existing,
          requestedAccommodationId,
          requestedRoomId: requested?.roomId ?? null,
          reason: `Student is already placed at ${existing.accommodationName} (${existing.leaseStart} → ${existing.leaseEnd}) and cannot be allocated to a second residence.`,
        });
        const { data } = await supabase
          .from("allocation_conflicts")
          .select("requires_university_approval")
          .eq("student_id", studentId)
          .eq("status", "open")
          .limit(1);
        universityPending = !!data?.[0]?.requires_university_approval;
      } catch {
        // conflict logging must never hide the blocking message
      }
      throw new Error(placementConflictMessage(existing, universityPending));
    }

    if (overlaps) {
      throw new Error(
        `This student already has an active lease${existing.roomNumber ? ` in room ${existing.roomNumber}` : ""} from ${existing.leaseStart} to ${existing.leaseEnd}. End that lease before allocating another room.`,
      );
    }
  }
}


/** Turns Postgres trigger exceptions into readable admin-facing copy. */
export function friendlyAllocationError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/fully booked/i.test(msg)) return msg;
  if (/already allocated/i.test(msg)) return msg;
  if (/duplicate key/i.test(msg)) return "That room and bed are already allocated for an overlapping lease period.";
  return msg || "Allocation failed";
}
