/**
 * Student data freeze: hides student names, SA ID numbers and student numbers
 * from every account (including the student's own and admins) by rewriting
 * database responses in the browser before any screen sees them.
 *
 * Writes (uploads, matching inside the database) still use the real values.
 * Turn off by setting FREEZE_STUDENT_DATA = false.
 */
export const FREEZE_STUDENT_DATA = false;

const ALWAYS = new Set([
  "first_name",
  "last_name",
  "student_number",
  "id_number",
  "sa_id_number",
  "student_name",
  "funded_name",
  "id_document_number",
]);
// full_name is also used for staff, so only mask it on student-centred tables / RPCs.
const STUDENT_SOURCES = [
  "students",
  "student_profiles",
  "funded_list_entries",
  "pay_batch_items",
  "provider_applicant_reviews",
  "residence_reps",
  "funded_match_for_building",
  "rpc/",
];
const ROOM_KEYS = ["room_number", "room_label", "room_name"];

function roomOf(o: any): string | null {
  for (const k of ROOM_KEYS) if (o?.[k]) return String(o[k]);
  const r = o?.room ?? o?.rooms;
  if (r && typeof r === "object" && !Array.isArray(r))
    for (const k of [...ROOM_KEYS, "number", "label", "name"]) if (r[k]) return String(r[k]);
  return null;
}

function mask(v: any, studentCtx: boolean, room: string | null = null): any {
  if (Array.isArray(v)) return v.map((x) => mask(x, studentCtx, room));
  if (!v || typeof v !== "object") return v;
  const here = roomOf(v) ?? room;
  const label = here ? `Student · Room ${here}` : "Student";
  const looksStudent = studentCtx || "student_number" in v || "first_name" in v;
  const out: any = {};
  for (const [k, val] of Object.entries(v)) {
    if (val != null && val !== "" && (ALWAYS.has(k) || (k === "full_name" && looksStudent))) {
      out[k] =
        k === "first_name" || k === "full_name" || k === "student_name" || k === "funded_name"
          ? label
          : k === "last_name"
            ? ""
            : "Hidden";
    } else {
      const child = k === "student" || k === "students" || k === "student_profile";
      out[k] = mask(val, studentCtx || child, here);
    }
  }
  return out;
}

/**
 * True when a value looks like a freeze placeholder rather than real data.
 * Used to keep masked values from being saved back over real records.
 */
export function isMaskedStudentValue(key: string, value: unknown): boolean {
  if (!FREEZE_STUDENT_DATA || typeof value !== "string") return false;
  if (!ALWAYS.has(key) && key !== "full_name") return false;
  return value === "Hidden" || value === "Student" || value.startsWith("Student · Room ");
}

/** Remove freeze placeholders from a write payload so real values are never overwritten. */
export function stripMaskedStudentFields<T extends Record<string, unknown>>(payload: T): T {
  if (!FREEZE_STUDENT_DATA) return payload;
  const out: Record<string, unknown> = { ...payload };
  for (const [k, v] of Object.entries(out)) {
    if (isMaskedStudentValue(k, v)) delete out[k];
  }
  return out as T;
}

export function installStudentPrivacyFreeze() {
  if (!FREEZE_STUDENT_DATA || typeof window === "undefined" || (window as any).__studentFreeze)
    return;
  (window as any).__studentFreeze = true;
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await orig(input as any, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/rest/v1/") || !(res.headers.get("content-type") ?? "").includes("json"))
      return res;
    try {
      const data = await res.clone().json();
      const ctx = STUDENT_SOURCES.some((s) => url.includes(`/rest/v1/${s}`));
      const headers = new Headers(res.headers);
      headers.delete("content-length");
      return new Response(JSON.stringify(mask(data, ctx)), {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    } catch {
      return res;
    }
  };
}
