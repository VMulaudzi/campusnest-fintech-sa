/**
 * Date formatting pinned to South African time.
 *
 * Browsers render timestamps in whatever timezone the device is set to, which
 * made maintenance "reported" dates jump a day for anything logged late in the
 * evening. Every maintenance screen now formats through here instead.
 */

const TZ = "Africa/Johannesburg";

const DATE_FMT = new Intl.DateTimeFormat("en-ZA", {
  timeZone: TZ,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATETIME_FMT = new Intl.DateTimeFormat("en-ZA", {
  timeZone: TZ,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "23 Sep 2026" in SA time, or a dash when there is nothing to show. */
export function formatDateSA(value: string | Date | null | undefined, fallback = "—") {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return DATE_FMT.format(d);
}

/** "23 Sep 2026, 14:05" in SA time. */
export function formatDateTimeSA(value: string | Date | null | undefined, fallback = "—") {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return DATETIME_FMT.format(d).replace(", ", ", ");
}

/**
 * Due dates are captured as a plain calendar day and stored at UTC midnight.
 * Read the calendar day straight off the stored value so it never shifts.
 */
export function formatDueDate(value: string | null | undefined, fallback = "—") {
  if (!value) return fallback;
  const iso = String(value).slice(0, 10);
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return formatDateSA(value, fallback);
  return DATE_FMT.format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/** True when a job is past its due day and still not finished. */
export function isOverdue(dueAt: string | null | undefined, status: string) {
  if (!dueAt) return false;
  if (["completed", "paid", "cancelled"].includes(status)) return false;
  const iso = String(dueAt).slice(0, 10);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  return iso < today;
}

/** True for a request logged in the last 48 hours that nobody has picked up yet. */
export function isNewRequest(createdAt: string | null | undefined, status: string) {
  if (!createdAt || status !== "open") return false;
  return Date.now() - new Date(createdAt).getTime() < 48 * 60 * 60 * 1000;
}
