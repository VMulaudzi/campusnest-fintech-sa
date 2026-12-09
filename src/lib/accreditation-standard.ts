/**
 * Standard accreditation checklist + university-specific additions.
 *
 * - Standard items (university_id = null) apply to every university.
 * - The standard certificates (standard_code PLANS / ZONING / COO / COC / FIRE / STRUCT / ROOF) are locked:
 *   always mandatory, always on every checklist and scorecard (database triggers enforce this).
 *   Structural integrity = Structural Integrity Certificate + Roof Loading Certificate, both by a Professional Engineer.
 * - A university's own additions (university_id set) apply only to residences that serve it.
 */
export const STANDARD_CERTIFICATES = [
  { code: "PLANS", title: "Approved Building Plans", group: "Approved building plans" },
  { code: "ZONING", title: "Zoning Certificate", group: "Zoning" },
  { code: "COO", title: "Certificate of Occupancy (COO)", group: "Occupancy" },
  { code: "COC", title: "Electrical Certificate of Compliance (CoC)", group: "Electrical" },
  { code: "FIRE", title: "Fire Certificate (SANS)", group: "Fire" },
  {
    code: "STRUCT",
    title: "Structural Integrity Certificate (Professional Engineer)",
    group: "Structural integrity",
  },
  {
    code: "ROOF",
    title: "Roof Loading Certificate (Professional Engineer)",
    group: "Structural integrity",
  },
] as const;

/** One-line, plain-language list of the locked certificates for on-screen help text. */
export const STANDARD_CERTIFICATES_SUMMARY =
  "Approved Building Plans, Zoning Certificate, Certificate of Occupancy (COO), Electrical CoC, Fire Certificate, " +
  "and for structural integrity the Structural Integrity and Roof Loading Certificates by a Professional Engineer";

export type StandardCode = (typeof STANDARD_CERTIFICATES)[number]["code"];

export type ChecklistScopeItem = { university_id: string | null; standard_code: string | null };

export function isLockedStandard(item: { standard_code?: string | null }): boolean {
  return !!item.standard_code;
}

/** Does this checklist item belong on a residence that serves these universities? */
export function itemAppliesToResidence(
  itemUniversityId: string | null,
  residenceUniversityIds: string[],
): boolean {
  return itemUniversityId === null || residenceUniversityIds.includes(itemUniversityId);
}

export type ChecklistRights = { edit: boolean; remove: boolean; changeMandatory: boolean };

/**
 * What a viewer may do with a checklist item.
 * Super admins manage the standard checklist and every university's additions;
 * university staff manage only their own university's additions; nobody removes
 * a standard certificate or makes it optional.
 */
export function checklistRights(
  item: ChecklistScopeItem,
  viewer: { isSuperAdmin: boolean; manageableUniversityIds: string[] },
): ChecklistRights {
  const locked = isLockedStandard(item);
  const owns =
    item.university_id === null
      ? viewer.isSuperAdmin
      : viewer.isSuperAdmin || viewer.manageableUniversityIds.includes(item.university_id);
  if (!owns) return { edit: false, remove: false, changeMandatory: false };
  return { edit: true, remove: !locked, changeMandatory: !locked };
}

/** Standard certificates a scorecard is missing (given its criteria's standard codes). */
export function missingStandardCertificates(codes: (string | null | undefined)[]): StandardCode[] {
  const have = new Set(codes.filter(Boolean));
  return STANDARD_CERTIFICATES.map((c) => c.code).filter((c) => !have.has(c));
}

/** Unique code for a new university addition, e.g. "UNIVEN-LX3K9A". */
export function additionCode(shortCode: string | null | undefined, now: number): string {
  const prefix =
    (shortCode ?? "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 10) || "UNI";
  return `${prefix}-${now.toString(36).toUpperCase()}`;
}
