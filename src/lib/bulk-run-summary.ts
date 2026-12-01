/** Branded run-summary email for bulk sign-in provisioning runs (pure, client-safe). */
import type { ProvisionInput, ProvisionResult, ProvisionRow } from "@/lib/bulk-accounts";

const BRAND = "#1f7a4d";

export type RunSummaryInput = {
  kind: "student" | "provider";
  input: ProvisionInput;
  result: ProvisionResult;
  actorEmail?: string | null;
  /** Absolute site origin, e.g. https://campusnest-fintech-sa.lovable.app */
  baseUrl: string;
  when?: Date;
};

export function isBlockedOutcome(outcome: string): boolean {
  return outcome === "skipped" || outcome === "error";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function csvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One CSV row per record in the run, marked linked or blocked. */
export function runCsv(rows: ProvisionRow[]): string {
  const header = ["record", "email", "status", "outcome", "welcome_email", "detail", "reason_fields", "reason_codes", "reason_details"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        csvCell(r.label),
        csvCell(r.email),
        csvCell(isBlockedOutcome(r.outcome) ? "blocked" : "linked"),
        csvCell(r.outcome),
        csvCell(r.emailed ? "sent" : ""),
        csvCell(r.detail ?? r.emailError ?? ""),
        csvCell((r.reasons ?? []).map((x) => x.field).join(" | ")),
        csvCell((r.reasons ?? []).map((x) => x.code).join(" | ")),
        csvCell((r.reasons ?? []).map((x) => `${x.field}:${x.code} — ${x.message}${x.value ? ` (got: ${x.value})` : ""}`).join(" | ")),
      ].join(","),
    );
  }
  return lines.join("\n");
}

export function runCsvFilename(kind: "student" | "provider", when = new Date()): string {
  return `grow-link-bulk-${kind}-run-${when.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
}

export function runSummarySubject(args: RunSummaryInput): string {
  const { result, kind } = args;
  const blocked = result.rows.filter((r) => isBlockedOutcome(r.outcome)).length;
  const noun = kind === "student" ? "student" : "provider";
  return `Bulk ${noun} sign-in run — ${result.total - blocked} linked, ${blocked} blocked`;
}

function counts(result: ProvisionResult) {
  const blocked = result.rows.filter((r) => isBlockedOutcome(r.outcome)).length;
  return [
    ["Records processed", result.total],
    ["Accounts created", result.created],
    ["Linked to existing accounts", result.linked],
    ["Passwords reset", result.reset],
    ["Linked records (total)", result.total - blocked],
    ["Blocked records", blocked],
    ["Skipped (missing details)", result.skipped],
    ["Errors", result.failed],
    ["Welcome emails sent", result.emailed],
  ] as const;
}

export function runSummaryHtml(args: RunSummaryInput): string {
  const { kind, input, result, actorEmail, baseUrl, when = new Date() } = args;
  const historyUrl = `${baseUrl.replace(/\/$/, "")}/admin/bulk-accounts`;
  const blockedRows = result.rows.filter((r) => isBlockedOutcome(r.outcome)).slice(0, 15);
  const rowsHtml = counts(result)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#475569;font-size:14px">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right;font-weight:600;font-size:14px">${value}</td></tr>`,
    )
    .join("");
  const blockedHtml = blockedRows.length
    ? `<h3 style="margin:24px 0 8px;font-size:15px;color:#0f172a">Records needing attention</h3>
       <ul style="margin:0;padding-left:18px;color:#475569;font-size:13px;line-height:1.6">
       ${blockedRows
         .map(
           (r) =>
             `<li>${escapeHtml(r.label)} — ${escapeHtml(r.email || "no email")} · ${escapeHtml(
               (r.reasons ?? []).length
                 ? (r.reasons ?? []).map((x) => `${x.field}: ${x.code} — ${x.message}`).join("; ")
                 : (r.detail ?? r.outcome),
             )}</li>`,
         )
         .join("")}
       </ul>`
    : `<p style="margin:24px 0 0;color:#475569;font-size:14px">No blocked records — every candidate was linked.</p>`;

  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:600px;margin:0 auto;padding:24px">
    <div style="border-top:4px solid ${BRAND};border-radius:8px;border:1px solid #e2e8f0;padding:24px">
      <p style="margin:0;color:${BRAND};font-weight:700;letter-spacing:.04em;font-size:12px">GROW-LINK</p>
      <h1 style="margin:8px 0 4px;font-size:20px;color:#0f172a">Bulk ${escapeHtml(kind)} sign-in run complete</h1>
      <p style="margin:0 0 16px;color:#64748b;font-size:13px">
        ${escapeHtml(when.toUTCString())} · scope: ${escapeHtml(input.ids?.length ? `selected (${input.ids.length})` : "all")}
        ${actorEmail ? ` · run by ${escapeHtml(actorEmail)}` : ""}
      </p>
      <table style="width:100%;border-collapse:collapse;border-top:1px solid #e2e8f0">${rowsHtml}</table>
      ${blockedHtml}
      <p style="margin:24px 0 0">
        <a href="${escapeHtml(historyUrl)}" style="background:${BRAND};color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block;font-size:14px">Open run history</a>
      </p>
      <p style="margin:16px 0 0;color:#64748b;font-size:12px">The full record-by-record CSV is attached to this email, and can also be re-exported from the run history page.</p>
    </div>
  </div></body></html>`;
}

export function runSummaryText(args: RunSummaryInput): string {
  const { kind, result, baseUrl, when = new Date() } = args;
  const lines = [
    `Bulk ${kind} sign-in run complete — ${when.toUTCString()}`,
    "",
    ...counts(result).map(([label, value]) => `${label}: ${value}`),
    "",
    `Run history: ${baseUrl.replace(/\/$/, "")}/admin/bulk-accounts`,
    "The full record-by-record CSV is attached.",
  ];
  return lines.join("\n");
}
