/**
 * Building finance categories shared by every income/expense capture form,
 * the NOI page and its drill-downs. "Other" is handled separately in the forms
 * so users can type their own item name.
 */
export const INCOME_CATEGORIES = [
  "rent",
  "deposit",
  "utilities recovery",
  "student transport",
  "wifi",
  "parking",
  "laundry",
  "penalties",
] as const;

export const EXPENSE_CATEGORIES = [
  "utilities: electricity",
  "utilities: water",
  "gas",
  "fuel",
  "student transport",
  "wifi",
  "plumbing",
  "electrical",
  "carpentry",
  "painting",
  "tiling",
  "cleaning",
  "security",
  "insurance",
  "rates & taxes",
  "salaries",
  "repairs",
  "waste",
  "management fee",
] as const;

/** Friendly label for a stored category, e.g. "wifi" -> "WiFi". */
export function categoryLabel(c: string): string {
  if (c === "wifi") return "WiFi";
  if (c === "gas") return "Gas cost";
  return c.charAt(0).toUpperCase() + c.slice(1);
}

/** Normalise a typed "Other" item into a stored category (lower-case, single spaces). */
export function normaliseCustomCategory(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 60);
}

/** Storage path for an invoice photo: first folder is the building, so access follows building rights. */
export function invoiceStoragePath(accommodationId: string, fileName: string, now = Date.now()): string {
  const ext = (fileName.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  return `${accommodationId}/${now}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}
