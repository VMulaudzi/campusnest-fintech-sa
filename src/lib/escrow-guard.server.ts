/**
 * Grow-Link Pay — escrow gate for releases and disbursements.
 *
 * Money only leaves the platform once an escrow agent has approved the escrow
 * account covering that payment. The covering account is the most specific of:
 * residence-level → funder-level → a general (platform-wide) escrow account.
 */

export type EscrowCover = {
  id: string;
  name: string;
  status: string;
  agentUserId: string | null;
} | null;

/** Find the escrow account covering a residence / funder pair, approved or not. */
export async function resolveEscrowCover(
  db: any,
  input: { accommodationId?: string | null; funderId?: string | null },
): Promise<EscrowCover> {
  const { data, error } = await db.rpc("resolve_escrow_account", {
    _accommodation_id: input.accommodationId ?? null,
    _funder_id: input.funderId ?? null,
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    id: row.id as string,
    name: row.name as string,
    status: row.status as string,
    agentUserId: (row.agent_user_id as string | null) ?? null,
  };
}

/** Find the funder backing a student, via their most recent bursary. */
export async function funderForStudent(db: any, studentId: string | null | undefined) {
  if (!studentId) return null;
  const { data } = await db
    .from("bursaries")
    .select("funder_id, created_at")
    .eq("student_id", studentId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.funder_id as string | null) ?? null;
}

/**
 * Throw unless an escrow agent has approved the covering escrow account.
 * Returns the approved account so callers can record it on the audit trail.
 */
export async function assertEscrowApproved(
  db: any,
  input: { accommodationId?: string | null; funderId?: string | null; what?: string },
) {
  const cover = await resolveEscrowCover(db, input);
  const what = input.what ?? "This payment";
  if (!cover) {
    throw new Error(
      `${what} cannot be released yet: no escrow account covers this payment. Set one up under Grow-Link Pay → Escrow accounts and have an escrow agent approve it.`,
    );
  }
  if (cover.status !== "approved") {
    const reason =
      cover.status === "pending_approval"
        ? "is still awaiting escrow-agent approval"
        : cover.status === "suspended"
          ? "is suspended"
          : cover.status === "rejected"
            ? "was rejected"
            : "is still a draft";
    throw new Error(`${what} cannot be released: the escrow account “${cover.name}” ${reason}.`);
  }
  return cover;
}
