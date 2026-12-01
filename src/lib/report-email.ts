import { DEFAULT_REPORT_BRANDING, normalizeBranding, type ReportBranding } from "./report-branding";

export type EmailKpi = { label: string; value: string; hint?: string };
export type EmailStage = { label: string; count: number; note?: string };
export type EmailTable = { headers: string[]; rows: (string | number)[][] };

export type ReportEmailInput = {
  title: string;
  subtitle?: string;
  branding?: ReportBranding | null;
  kpis?: EmailKpi[];
  funnel?: EmailStage[];
  table?: EmailTable;
  /** Max table rows rendered inline in the email body. */
  maxRows?: number;
  /** Optional note shown above the footer (e.g. "This is a test send"). */
  note?: string;
};

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function buildReportEmailSubject(input: ReportEmailInput) {
  const brand = normalizeBranding(input.branding).brandName || DEFAULT_REPORT_BRANDING.brandName;
  return `${brand} · ${input.title}${input.subtitle ? ` — ${input.subtitle}` : ""}`;
}

/** Renders an inline-styled, email-client-safe HTML report. */
export function buildReportEmailHtml(input: ReportEmailInput): string {
  const b = normalizeBranding(input.branding);
  const maxRows = input.maxRows ?? 15;
  const rows = input.table?.rows.slice(0, maxRows) ?? [];
  const hiddenRows = Math.max(0, (input.table?.rows.length ?? 0) - rows.length);
  const maxCount = Math.max(1, ...(input.funnel ?? []).map((s) => s.count));

  const kpiCells = (input.kpis ?? [])
    .map(
      (k) => `<td style="padding:10px 12px;border:1px solid #e5e7eb;border-radius:8px;vertical-align:top;">
        <div style="font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#6b7280;">${esc(k.label)}</div>
        <div style="font-size:22px;font-weight:700;color:${esc(b.brandColor)};margin-top:2px;">${esc(k.value)}</div>
        ${k.hint ? `<div style="font-size:11px;color:#6b7280;margin-top:2px;">${esc(k.hint)}</div>` : ""}
      </td>`,
    )
    .join("");

  const funnelRows = (input.funnel ?? [])
    .map((s) => {
      const width = Math.max(4, Math.round((s.count / maxCount) * 100));
      return `<tr>
        <td style="padding:6px 8px 6px 0;font-size:13px;color:#111827;white-space:nowrap;">${esc(s.label)}</td>
        <td style="padding:6px 0;width:100%;">
          <div style="background:#f1f5f9;border-radius:4px;">
            <div style="width:${width}%;background:${esc(b.brandColor)};height:10px;border-radius:4px;"></div>
          </div>
        </td>
        <td style="padding:6px 0 6px 10px;font-size:13px;font-weight:600;color:#111827;text-align:right;white-space:nowrap;">${s.count.toLocaleString()}</td>
        <td style="padding:6px 0 6px 10px;font-size:11px;color:#6b7280;white-space:nowrap;">${esc(s.note ?? "")}</td>
      </tr>`;
    })
    .join("");

  const tableHtml = input.table
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:8px;">
        <tr>${input.table.headers
          .map(
            (h) =>
              `<th style="text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#6b7280;border-bottom:2px solid #e5e7eb;padding:6px 8px;">${esc(h)}</th>`,
          )
          .join("")}</tr>
        ${rows
          .map(
            (r) =>
              `<tr>${r
                .map(
                  (c) =>
                    `<td style="font-size:12px;color:#111827;border-bottom:1px solid #f1f5f9;padding:6px 8px;">${esc(c)}</td>`,
                )
                .join("")}</tr>`,
          )
          .join("")}
      </table>
      ${hiddenRows ? `<div style="font-size:11px;color:#6b7280;margin-top:6px;">+ ${hiddenRows} more row(s) in the attached CSV.</div>` : ""}`
    : "";

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${esc(input.title)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <div style="max-width:680px;margin:0 auto;padding:24px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:3px solid ${esc(b.brandColor)};padding-bottom:12px;">
      <tr>
        ${b.logoUrl ? `<td style="width:56px;vertical-align:middle;"><img src="${esc(b.logoUrl)}" alt="${esc(b.brandName)} logo" width="48" style="display:block;border:0;" /></td>` : ""}
        <td style="vertical-align:middle;">
          <div style="font-size:18px;font-weight:700;color:${esc(b.brandColor)};">${esc(b.brandName)}</div>
          <div style="font-size:12px;color:#6b7280;">${esc(b.brandTagline)}</div>
        </td>
        <td style="text-align:right;vertical-align:middle;font-size:11px;color:#6b7280;">${esc(new Date().toLocaleDateString())}</td>
      </tr>
    </table>

    <h1 style="font-size:20px;margin:20px 0 4px;">${esc(input.title)}</h1>
    ${input.subtitle ? `<div style="font-size:13px;color:#6b7280;margin-bottom:16px;">${esc(input.subtitle)}</div>` : ""}

    ${kpiCells ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="border-collapse:separate;margin-top:8px;"><tr>${kpiCells}</tr></table>` : ""}

    ${funnelRows ? `<h2 style="font-size:14px;margin:24px 0 4px;">Conversion funnel</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${funnelRows}</table>` : ""}

    ${tableHtml ? `<h2 style="font-size:14px;margin:24px 0 4px;">Listing performance</h2>${tableHtml}` : ""}

    ${input.note ? `<div style="margin-top:20px;padding:10px 12px;background:#f8fafc;border-left:3px solid ${esc(b.brandColor)};font-size:12px;color:#374151;">${esc(input.note)}</div>` : ""}

    <div style="margin-top:28px;border-top:1px solid #e5e7eb;padding-top:10px;font-size:11px;color:#6b7280;">${esc(b.footerText)}</div>
  </div>
</body></html>`;
}

export function buildReportEmailText(input: ReportEmailInput): string {
  const lines: string[] = [input.title];
  if (input.subtitle) lines.push(input.subtitle);
  for (const k of input.kpis ?? []) lines.push(`${k.label}: ${k.value}${k.hint ? ` (${k.hint})` : ""}`);
  for (const s of input.funnel ?? []) lines.push(`${s.label}: ${s.count}${s.note ? ` — ${s.note}` : ""}`);
  if (input.note) lines.push(input.note);
  return lines.join("\n");
}
