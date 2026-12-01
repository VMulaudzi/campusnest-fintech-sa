// Shared types and pure helpers for application automation.
export const APPLICATION_BUCKET = "application-documents";

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type DocumentCheck = {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail" | "missing";
  detail: string;
};

export type VerificationResult = {
  status: "pass" | "warn" | "fail";
  summary: string;
  checks: DocumentCheck[];
  extracted: Record<string, string | null>;
  checked_at: string;
};

export function parseAIJSON<T>(raw: string): T {
  const cleaned = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  return JSON.parse(first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned) as T;
}

export function countBy<T>(rows: T[], key: (row: T) => string) {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const k = key(row) ?? "unknown";
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function toBase64(buf: Uint8Array): string {
  let binary = "";
  for (const byte of buf) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export const VERIFICATION_INSTRUCTIONS =
  "Perform these checks:\n" +
  "1. id_identity — does the full name on the ID document match the applicant's captured full name (allow initials, middle names, ordering)?\n" +
  "2. id_number — does the ID number on the ID document match the captured ID number exactly?\n" +
  "3. registration_year — does the academic year on the proof of registration equal the application's academic year?\n" +
  "4. funding_year — does the academic year / period on the proof of funding (bursary, sponsorship or payer letter) equal the application's academic year?\n" +
  "5. funder_liability — if the student is privately funded, is there a signed acceptance of liability and a funder ID copy attached?\n\n" +
  'Respond with JSON: {"status":"pass|warn|fail","summary":"one or two sentences","checks":[{"key":"","label":"","status":"pass|warn|fail|missing","detail":""}],' +
  '"extracted":{"id_full_name":null,"id_number":null,"registration_year":null,"funding_year":null,"funder_signatory":null}}. ' +
  'Use "missing" when the supporting document was not supplied, "fail" for a genuine mismatch, "warn" when unreadable or ambiguous. ' +
  "Overall status is fail if any check fails, warn if any check is warn/missing, otherwise pass.";
