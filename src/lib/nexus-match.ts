import { formatDueDate } from "@/lib/dates";

/** Minimum score an opportunity must reach before it is shown as a match. */
export const MATCH_MIN_SCORE = 85;

const TZ = "Africa/Johannesburg";

/** Today's calendar day in South Africa, as YYYY-MM-DD. */
export function todaySA(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

/**
 * A listing is expired once its closing day has passed in SA time. Listings
 * closing today are still open; listings with no closing date never expire.
 */
export function isOpportunityExpired(closesAt: string | null | undefined, now: Date = new Date()) {
  if (!closesAt) return false;
  const day = String(closesAt).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day < todaySA(now);
}

/** PostgREST `or` filter that keeps listings still open (or with no closing date). */
export function stillOpenFilter(now: Date = new Date()) {
  return `closes_at.is.null,closes_at.gte.${todaySA(now)}`;
}

export const NO_CLOSING_DATE_LABEL = "No confirmed closing date";

export type ClosingState = "none" | "open" | "today" | "closed";

export function closingState(
  closesAt: string | null | undefined,
  now: Date = new Date(),
): ClosingState {
  if (!closesAt) return "none";
  const day = String(closesAt).slice(0, 10);
  const today = todaySA(now);
  if (day < today) return "closed";
  if (day === today) return "today";
  return "open";
}

/** Short wording shown on every listing card. */
export function closingDateLabel(closesAt: string | null | undefined, now: Date = new Date()) {
  const state = closingState(closesAt, now);
  if (state === "none") return NO_CLOSING_DATE_LABEL;
  if (state === "today") return "Closes today";
  if (state === "closed") return `Closed ${formatDueDate(closesAt)}`;
  return `Closes ${formatDueDate(closesAt)}`;
}
