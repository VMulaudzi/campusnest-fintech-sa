/**
 * Student emergency / security alert rules shared by the student button,
 * the staff alert board and tests. The database functions
 * raise_security_alert / respond_security_alert / cancel_security_alert
 * enforce the same rules server-side.
 */
export type AlertType = "security" | "medical" | "fire" | "other";
export type AlertStatus = "open" | "acknowledged" | "resolved" | "false_alarm" | "cancelled";

export const ALERT_TYPES: Array<{ value: AlertType; label: string; hint: string }> = [
  {
    value: "security",
    label: "Security threat",
    hint: "Intruder, break-in, assault or theft happening now",
  },
  { value: "medical", label: "Medical", hint: "Someone is hurt or seriously ill" },
  { value: "fire", label: "Fire or smoke", hint: "Fire, smoke or a gas smell" },
  { value: "other", label: "Other emergency", hint: "Anything else that needs help now" },
];

export const STATUS_LABEL: Record<AlertStatus, string> = {
  open: "Sent — waiting for the residence team",
  acknowledged: "Seen — help is on the way",
  resolved: "Closed",
  false_alarm: "Closed as a false alarm",
  cancelled: "Cancelled — student is safe",
};

export function isAlertStatus(value: string): value is AlertStatus {
  return Object.prototype.hasOwnProperty.call(STATUS_LABEL, value);
}

export function parseAlertStatus(value: string): AlertStatus {
  if (!isAlertStatus(value)) throw new Error(`Unknown security alert status: ${value}`);
  return value;
}

export const STAFF_STATUS_LABEL: Record<AlertStatus, string> = {
  open: "New",
  acknowledged: "Responding",
  resolved: "Resolved",
  false_alarm: "False alarm",
  cancelled: "Cancelled by student",
};

/** How long the student must hold the button, so a pocket tap never sends an alert. */
export const HOLD_TO_SEND_MS = 2000;
/** A second press inside this window updates the same alert instead of sending a new one. */
export const REPEAT_WINDOW_MINUTES = 2;

/** National numbers shown next to the button (South Africa). */
export const SA_EMERGENCY_NUMBERS = [
  { label: "Police (SAPS)", number: "10111" },
  { label: "Ambulance", number: "10177" },
  { label: "Any emergency from a cell phone", number: "112" },
] as const;

export function isActiveAlert(status: AlertStatus): boolean {
  return status === "open" || status === "acknowledged";
}

/** What the residence team / Grow-Link staff may do next with an alert. */
export function staffNextStatuses(status: AlertStatus): AlertStatus[] {
  if (status === "open") return ["acknowledged", "resolved", "false_alarm"];
  if (status === "acknowledged") return ["resolved", "false_alarm"];
  return [];
}

/** Closing an alert always needs a note saying what happened. */
export function needsNote(next: AlertStatus): boolean {
  return next === "resolved" || next === "false_alarm";
}

export function alertTypeLabel(t: string): string {
  return ALERT_TYPES.find((a) => a.value === t)?.label ?? "Emergency";
}

export function telHref(phone: string | null | undefined): string | null {
  const digits = String(phone ?? "").replace(/[^\d+]/g, "");
  return digits.length >= 3 ? `tel:${digits}` : null;
}

export function mapLink(
  lat: number | string | null | undefined,
  lng: number | string | null | undefined,
): string | null {
  const la = Number(lat),
    ln = Number(lng);
  if (lat == null || lng == null || !Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (Math.abs(la) > 90 || Math.abs(ln) > 180) return null;
  return `https://www.google.com/maps?q=${la.toFixed(6)},${ln.toFixed(6)}`;
}

export function minutesAgo(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

export function saTime(iso: string): string {
  return new Date(iso).toLocaleString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/* ── U-Alert security company dispatch ─────────────────────────────── */

export type CompanyStatus = "none" | "notified" | "accepted" | "on_scene" | "closed";
export type CompanyAction = "accept" | "on_scene" | "resolved" | "false_alarm";

/** How the residence's security company has responded, in plain words for the student and staff. */
export const COMPANY_STATUS_LABEL: Record<CompanyStatus, string> = {
  none: "No security company alerted",
  notified: "Security company alerted — waiting for them to accept",
  accepted: "Security company accepted — officer on the way",
  on_scene: "Security officer has arrived",
  closed: "Security company response closed",
};

/** If the company has not accepted within this time, students and staff are told to phone them. */
export const COMPANY_ACCEPT_TIMEOUT_MINUTES = 3;
export const MAX_ETA_MINUTES = 180;

/** What the security company control room may do next. Closing is only allowed once they have accepted. */
export function companyNextActions(
  alertStatus: AlertStatus,
  companyStatus: CompanyStatus,
): CompanyAction[] {
  if (!isActiveAlert(alertStatus)) return [];
  if (companyStatus === "notified") return ["accept"];
  if (companyStatus === "accepted") return ["on_scene", "resolved", "false_alarm"];
  if (companyStatus === "on_scene") return ["resolved", "false_alarm"];
  return [];
}

/** Accepting needs who is coming and a whole-minute arrival time between 1 and 180. */
export function validEta(minutes: number | null | undefined): boolean {
  return (
    typeof minutes === "number" &&
    Number.isInteger(minutes) &&
    minutes >= 1 &&
    minutes <= MAX_ETA_MINUTES
  );
}

/** True when the company was alerted but still hasn't accepted after the timeout — show "call them now". */
export function companyAcceptOverdue(
  companyStatus: CompanyStatus,
  notifiedAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (companyStatus !== "notified" || !notifiedAt) return false;
  return now - new Date(notifiedAt).getTime() >= COMPANY_ACCEPT_TIMEOUT_MINUTES * 60_000;
}

/** Expected arrival clock time (SA time) from when the company accepted. */
export function etaClock(
  acceptedAt: string | null | undefined,
  etaMinutes: number | null | undefined,
): string | null {
  if (!acceptedAt || !validEta(etaMinutes ?? null)) return null;
  const t = new Date(new Date(acceptedAt).getTime() + (etaMinutes as number) * 60_000);
  return t.toLocaleTimeString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Timeline step titles (the database writes the step and its detail; the app only names it). */
export const TIMELINE_LABEL: Record<string, string> = {
  raised: "Emergency button pressed",
  pressed_again: "Pressed again",
  team_notified: "Residence team alerted",
  company_notified: "Security company alerted",
  company_not_reached: "Security company not reached",
  no_company: "No security company on Grow-Link",
  acknowledged: "Residence team responding",
  company_accepted: "Security company accepted",
  company_on_scene: "Security officer arrived",
  resolved: "Alert closed",
  false_alarm: "Closed as a false alarm",
  cancelled: "Student marked safe",
};
export function timelineLabel(event: string): string {
  return TIMELINE_LABEL[event] ?? "Update";
}
