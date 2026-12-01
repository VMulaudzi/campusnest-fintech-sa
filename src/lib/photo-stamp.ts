/**
 * Rules for stamped photos and on-site residence locations.
 *
 * Every photo in Grow-Link is taken live with the in-app camera (no gallery uploads) and carries
 * a printed stamp: GPS location, date and time (server clock, SA time), the device identifier and a
 * Photo ID that can be verified against the photo register (register_photo_capture / verify_photo_capture).
 */

/** Residence pins must be at least this accurate; matches capture_accommodation_location(). */
export const MAX_RESIDENCE_PIN_ACCURACY_M = 100;

const DEVICE_KEY = "gl-device-id";
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I

/** Format random bytes as a readable device identifier, e.g. "GL-7F3K-92QD". */
export function formatDeviceId(bytes: Uint8Array): string {
  const chars = Array.from(bytes.slice(0, 8), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `GL-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function isDeviceId(v: string | null | undefined): v is string {
  return !!v && /^GL-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(v);
}

/**
 * This device's identifier. Browsers don't reveal a phone's serial number or IMEI, so Grow-Link
 * issues each device its own identifier the first time it takes a photo and keeps it on the device.
 * Call only in the browser (event handlers / effects).
 */
export function getDeviceId(): string {
  const existing = localStorage.getItem(DEVICE_KEY);
  if (isDeviceId(existing)) return existing;
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const id = formatDeviceId(bytes);
  localStorage.setItem(DEVICE_KEY, id);
  return id;
}

/** Plain device description from the browser, e.g. "Android 14 · Samsung SM-A546E · Chrome". */
export function describeDevice(userAgent: string): string {
  const ua = userAgent;
  let os = "Unknown device";
  const android = ua.match(/Android\s([\d.]+)/);
  const ios = ua.match(/(iPhone|iPad).*?OS\s([\d_]+)/);
  if (android) os = `Android ${android[1]}`;
  else if (ios) os = `${ios[1]} iOS ${ios[2].replace(/_/g, ".")}`;
  else if (/Windows NT/.test(ua)) os = "Windows";
  else if (/Mac OS X/.test(ua)) os = "Mac";
  else if (/Linux/.test(ua)) os = "Linux";
  const model = android ? ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\sBuild|\))/)?.[1]?.trim() : null;
  const browser = /EdgA?\//.test(ua) ? "Edge"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /CriOS|Chrome\//.test(ua) ? "Chrome"
    : /FxiOS|Firefox\//.test(ua) ? "Firefox"
    : /Safari\//.test(ua) ? "Safari" : "Browser";
  return [os, model && model !== "K" ? model : null, browser].filter(Boolean).join(" · ");
}

/** "16 Nov 2026 15:42:07 SAST" — always South African time, whatever the device clock zone. */
export function formatStampTime(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg", day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")} ${get("hour")}:${get("minute")}:${get("second")} SAST`;
}

export function formatCoords(lat: number, lng: number): string {
  const ns = lat < 0 ? "S" : "N";
  const ew = lng < 0 ? "W" : "E";
  return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lng).toFixed(5)}° ${ew}`;
}

export function shortPhotoId(id: string): string {
  return `GLP-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

export type StampInput = {
  captureId: string;
  capturedAt: Date;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  deviceId: string;
  deviceLabel: string;
  context?: string | null;
};

/** The lines printed on the photo, top to bottom. */
export function stampLines(s: StampInput): string[] {
  const acc = s.accuracyM === null ? "" : ` (±${Math.round(s.accuracyM)} m)`;
  return [
    `Grow-Link${s.context ? ` · ${s.context}` : ""}`,
    formatStampTime(s.capturedAt),
    `GPS ${formatCoords(s.latitude, s.longitude)}${acc}`,
    `Device ${s.deviceId} · ${s.deviceLabel}`,
    `Photo ID ${shortPhotoId(s.captureId)}`,
  ];
}

/** File name carrying the full capture id so the photo can be traced back to the register. */
export function stampedFileName(captureId: string): string {
  return `GLP-${captureId}.jpg`;
}

/** Capture id from a stamped file name or storage path, if present. */
export function captureIdFromName(name: string | null | undefined): string | null {
  const m = (name ?? "").match(/GLP-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return m ? m[1].toLowerCase() : null;
}

export function residencePinAccepted(accuracyM: number | null | undefined): boolean {
  return accuracyM !== null && accuracyM !== undefined && accuracyM <= MAX_RESIDENCE_PIN_ACCURACY_M;
}

/** Straight-line distance in metres between two GPS points. */
export function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Image file types that must come from the in-app camera rather than a file picker. */
export function isImageFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name);
}

/**
 * Document pickers accept PDFs and office files only; photos must come from the in-app camera.
 * Returns the files that may be used and whether any gallery photo was refused.
 */
export function refuseGalleryPhotos<T extends { name: string; type: string }>(files: T[]): { allowed: T[]; refused: number } {
  const allowed = files.filter((f) => !isImageFile(f) || captureIdFromName(f.name) !== null);
  return { allowed, refused: files.length - allowed.length };
}

export const GALLERY_PHOTO_REFUSED =
  "Photos must be taken with the Grow-Link camera so they carry the location, date, time and device stamp. Use Take photo.";

/** File-picker accept list for documents (no pictures). */
export const DOCUMENT_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,application/pdf";

/** Friendly title for a saved file: stamped photos show their Photo ID. */
export function photoTitle(fileName: string | null | undefined): string {
  const id = captureIdFromName(fileName);
  return id ? `Photo ${shortPhotoId(id)}` : (fileName || "Document");
}
