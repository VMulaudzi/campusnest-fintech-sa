/**
 * Which provider compliance documents belong to a set of residences.
 *
 * A document belongs when it was filed against one of the residences, or when
 * it is a company-wide document (no residence) uploaded by the landlord who
 * owns one of them. Documents of any other landlord never qualify — so a
 * super admin opening one building only sees that building's paperwork.
 */
export type ComplianceDocLike = { accommodation_id: string | null; user_id: string | null };

const UUID = /^[0-9a-f-]{36}$/i;

export function docBelongsToBuildings(
  doc: ComplianceDocLike,
  buildingIds: string[],
  ownerIds: string[],
): boolean {
  if (doc.accommodation_id) return buildingIds.includes(doc.accommodation_id);
  return !!doc.user_id && ownerIds.includes(doc.user_id);
}

/** PostgREST `or` filter for the same rule, or null when nothing can match. */
export function complianceDocOrFilter(buildingIds: string[], ownerIds: string[]): string | null {
  const b = buildingIds.filter((id) => UUID.test(id));
  const o = ownerIds.filter((id) => UUID.test(id));
  const parts: string[] = [];
  if (b.length) parts.push(`accommodation_id.in.(${b.join(",")})`);
  if (o.length) parts.push(`and(accommodation_id.is.null,user_id.in.(${o.join(",")}))`);
  return parts.length ? parts.join(",") : null;
}

/**
 * Accounts whose company-wide documents belong to the residences in view:
 * each residence's owner, landlords linked by the residence contact email,
 * active team members (Res Managers etc.) of those owners, and — for a landlord
 * or team member viewing their own portal — the viewer, so their own uploads
 * for "All residences" never vanish after saving.
 */
export function companyDocUploaderIds(input: {
  buildings: { owner_user_id?: string | null; contact_email?: string | null }[];
  viewerId: string | null;
  viewerSeesAll: boolean;
  teamMembers: { owner_user_id: string; member_user_id: string | null }[];
  emailAccounts: { id: string; email: string | null }[];
}): string[] {
  const ids = new Set<string>();
  const owners = new Set<string>();
  for (const b of input.buildings) if (b.owner_user_id) owners.add(b.owner_user_id);
  owners.forEach((o) => ids.add(o));
  const emails = new Set(
    input.buildings.map((b) => b.contact_email?.trim().toLowerCase()).filter(Boolean) as string[],
  );
  for (const a of input.emailAccounts) if (a.email && emails.has(a.email.trim().toLowerCase())) ids.add(a.id);
  for (const t of input.teamMembers) if (t.member_user_id && owners.has(t.owner_user_id)) ids.add(t.member_user_id);
  if (input.viewerId && !input.viewerSeesAll) ids.add(input.viewerId);
  return [...ids].sort();
}
