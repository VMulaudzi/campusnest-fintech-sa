import { sendApplicationStatusEmail } from "@/lib/application-email.functions";

/**
 * Fire-and-forget applicant email when a room is allocated.
 * In-app notifications are raised by database triggers; this adds the email.
 */
export async function notifyRoomAllocated(applicationId: string | null | undefined) {
  if (!applicationId) return;
  try {
    await sendApplicationStatusEmail({
      data: { applicationId, status: "room_allocated" },
    });
  } catch (e) {
    console.error("Allocation email failed", e);
  }
}
