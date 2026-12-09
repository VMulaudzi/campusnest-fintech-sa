/**
 * Validation rules for accommodation records.
 *
 * Prevents inconsistent accreditation data from being saved — e.g. a residence
 * marked "accredited" with no reference number, no certificates, or an expiry
 * date in the past.
 */

export type AccommodationPayload = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const bool = (v: unknown) => v === true || v === "true" || v === "on";
const num = (v: unknown) => (v === null || v === "" || v === undefined ? null : Number(v));

/** Parses an ISO yyyy-mm-dd date into a Date at local midnight, or null. */
function parseDate(v: unknown): Date | null {
  const s = str(v);
  if (!s) return null;
  const d = new Date(`${s}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function today(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Returns a list of human-readable validation errors. Empty array = valid.
 */
export function validateAccommodation(payload: AccommodationPayload): string[] {
  const errors: string[] = [];

  const name = str(payload.name);
  if (!name) errors.push("Accommodation name is required.");

  const status = str(payload.accreditation_status) || "draft";
  const ref = str(payload.nsfas_reg_number);
  const expires = parseDate(payload.accreditation_expires_on);
  const fire = bool(payload.has_fire_safety_cert);
  const health = bool(payload.has_health_safety_cert);
  const zoning = bool(payload.has_zoning_cert);

  if (status === "accredited") {
    if (!ref) errors.push("Accredited residences need an accreditation reference number.");
    if (!expires) errors.push("Accredited residences need an accreditation expiry date.");
    else if (expires < today())
      errors.push(
        "Accreditation expiry date is in the past — set the status to “Expired” or extend the date.",
      );
    const missing = [
      !fire && "fire safety",
      !health && "health & safety",
      !zoning && "zoning",
    ].filter(Boolean) as string[];
    if (missing.length)
      errors.push(
        `Accredited residences must have these certificates ticked: ${missing.join(", ")}.`,
      );
    if (!str(payload.campus_id)) errors.push("Accredited residences must be linked to a campus.");
  }

  if (status === "expired") {
    if (!expires) errors.push("Expired residences need the accreditation expiry date that lapsed.");
    else if (expires >= today())
      errors.push(
        "Expiry date is in the future — use “Accredited” or “Pending” instead of “Expired”.",
      );
  }

  if (status === "rejected" && expires)
    errors.push("Rejected residences should not carry an accreditation expiry date.");

  // A draft may already carry a reference number (e.g. from a previous NSFAS
  // registration) — that is harmless, so it no longer blocks saving.

  const rooms = num(payload.total_rooms);
  if (rooms !== null && (!Number.isFinite(rooms) || rooms < 0))
    errors.push("Total rooms must be zero or more.");

  const distance = num(payload.distance_from_campus_km);
  if (distance !== null && (!Number.isFinite(distance) || distance < 0))
    errors.push("Distance from campus must be zero or more.");

  const email = str(payload.contact_email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
    errors.push("Provider sign-in email is not a valid email address.");

  const phone = str(payload.contact_phone);
  if (phone && phone.replace(/\D/g, "").length < 9)
    errors.push("Provider cell number must be at least 9 digits.");

  return errors;
}
