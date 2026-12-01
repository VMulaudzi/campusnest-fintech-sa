/** Shared reseller types + validators (client-safe: no server-only imports). */

export type CreateResellerInput = {
  email: string;
  fullName: string;
  phone?: string | null;
  company?: string | null;
  code?: string | null;
  commissionRate?: number;
};

export type ResellerReferralInput = {
  companyName: string;
  propertyName: string;
  contactPerson?: string | null;
  contactEmail: string;
  contactPhone?: string | null;
  city?: string | null;
  province?: string | null;
  totalRooms?: number | null;
  notes?: string | null;
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function text(value: unknown, field: string, max: number, required = true): string {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v && required) throw new Error(`${field} is required.`);
  if (v.length > max) throw new Error(`${field} must be ${max} characters or fewer.`);
  return v;
}

export function validateCreateReseller(input: CreateResellerInput): CreateResellerInput {
  const email = text(input?.email, "Email", 320);
  if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
  const rate = typeof input?.commissionRate === "number" ? input.commissionRate : 0.5;
  if (rate < 0 || rate > 1) throw new Error("Commission share must be between 0% and 100%.");
  return {
    email,
    fullName: text(input?.fullName, "Full name", 200),
    phone: text(input?.phone, "Phone", 20, false) || null,
    company: text(input?.company, "Company", 200, false) || null,
    code: text(input?.code, "Referral code", 40, false) || null,
    commissionRate: rate,
  };
}

export function validateResellerReferral(input: ResellerReferralInput): ResellerReferralInput {
  const contactEmail = text(input?.contactEmail, "Contact email", 320);
  if (!EMAIL.test(contactEmail)) throw new Error("Enter a valid contact email address.");
  const rooms =
    typeof input?.totalRooms === "number" && Number.isFinite(input.totalRooms)
      ? Math.max(0, Math.round(input.totalRooms))
      : null;
  return {
    companyName: text(input?.companyName, "Company name", 200),
    propertyName: text(input?.propertyName, "Property name", 200),
    contactPerson: text(input?.contactPerson, "Contact person", 200, false) || null,
    contactEmail,
    contactPhone: text(input?.contactPhone, "Contact phone", 20, false) || null,
    city: text(input?.city, "City", 120, false) || null,
    province: text(input?.province, "Province", 120, false) || null,
    totalRooms: rooms,
    notes: text(input?.notes, "Notes", 2000, false) || null,
  };
}

/** Formats cents as South African Rand. */
export function formatZar(cents: number | null | undefined): string {
  const value = (cents ?? 0) / 100;
  return new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(value);
}

export const COMMISSION_STATUS_LABELS: Record<string, string> = {
  pending: "Awaiting provider payment",
  payable: "Due to you",
  paid: "Paid out",
  cancelled: "Cancelled",
};

export const REFERRAL_STATUS_LABELS: Record<string, string> = {
  invited: "Invited",
  signed_up: "Signed up",
  active: "Active",
  rejected: "Declined",
};
