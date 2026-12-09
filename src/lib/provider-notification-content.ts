/** Pure builders for the "job assigned" notification sent to a service provider. */

export type ProviderJobDetails = {
  reference: string;
  title: string;
  description: string | null;
  category: string;
  priority: string;
  status: string;
  building: string | null;
  roomOrArea: string | null;
  reporterName: string | null;
  reporterRole: string | null;
  loggedAt: string | null;
  dueAt: string | null;
  notes: string | null;
  providerContact: string;
  senderName: string;
  signOff: string;
  contactLines: string[];
  completionUrl: string | null;
};

const human = (v: string | null | undefined) => (v ? v.replaceAll("_", " ") : "—");

export const formatDue = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-ZA", { dateStyle: "full", timeStyle: "short" })
    : "No due date set";

const detailRows = (d: ProviderJobDetails): Array<[string, string]> => [
  ["Reference", d.reference],
  ["Job", d.title],
  ["Category", human(d.category)],
  ["Priority", human(d.priority)],
  ["Status", human(d.status)],
  ["Building", d.building ?? "—"],
  ["Room / area", d.roomOrArea ?? "—"],
  [
    "Reported by",
    d.reporterName
      ? `${d.reporterName}${d.reporterRole ? ` (${human(d.reporterRole)})` : ""}`
      : "—",
  ],
  ["Logged", d.loggedAt ? new Date(d.loggedAt).toLocaleString("en-ZA") : "—"],
  ["Due by", formatDue(d.dueAt)],
];

export const buildProviderSubject = (d: ProviderJobDetails) =>
  `[${human(d.priority)}] Maintenance job assigned — ${d.title} (due ${formatDue(d.dueAt)})`;

export function buildProviderText(d: ProviderJobDetails): string {
  const lines = [
    `Hi ${d.providerContact},`,
    "",
    "You have been assigned a maintenance job.",
    "",
    ...detailRows(d).map(([k, v]) => `• ${k}: ${v}`),
  ];
  if (d.description) lines.push("", "Issue description:", d.description);
  if (d.notes) lines.push("", "Notes for you:", d.notes);
  if (d.completionUrl)
    lines.push("", "Accept the job and update its status here:", d.completionUrl);
  lines.push("", "Please confirm receipt and share an ETA.", "", d.signOff, ...d.contactLines);
  return lines.join("\n");
}

export function buildProviderWhatsapp(d: ProviderJobDetails): string {
  const lines = [
    `Hi ${d.providerContact}, you've been assigned a maintenance job.`,
    `• ${d.title} (${human(d.category)}, ${human(d.priority)} priority)`,
    `• Ref: ${d.reference}`,
    d.building ? `• Building: ${d.building}` : null,
    d.roomOrArea ? `• Room/area: ${d.roomOrArea}` : null,
    `• Due by: ${formatDue(d.dueAt)}`,
    d.notes ? `• Notes: ${d.notes}` : null,
    d.completionUrl ? `Accept & update job: ${d.completionUrl}` : null,
    "Please confirm receipt and share an ETA.",
    `— ${d.senderName}`,
  ].filter(Boolean) as string[];
  return lines.join("\n");
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildProviderHtml(d: ProviderJobDetails, brandColor: string): string {
  const rows = detailRows(d)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#64748b;font-size:13px;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-size:13px;color:#0f172a"><strong>${esc(v)}</strong></td></tr>`,
    )
    .join("");
  const block = (label: string, body: string) =>
    `<p style="margin:16px 0 4px;font-size:13px;color:#64748b">${esc(label)}</p><p style="margin:0;font-size:14px;color:#0f172a;white-space:pre-wrap">${esc(body)}</p>`;

  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:620px;margin:0 auto;padding:24px">
    <div style="border-top:4px solid ${esc(brandColor)};border-radius:6px;border:1px solid #e2e8f0;padding:20px">
      <h1 style="margin:0 0 4px;font-size:18px;color:#0f172a">Maintenance job assigned</h1>
      <p style="margin:0 0 16px;font-size:14px;color:#334155">Hi ${esc(d.providerContact)}, a job has been referred to you.</p>
      <table style="border-collapse:collapse;width:100%">${rows}</table>
      ${d.description ? block("Issue description", d.description) : ""}
      ${d.notes ? block("Notes for you", d.notes) : ""}
      ${
        d.completionUrl
          ? `<p style="margin:20px 0 0"><a href="${esc(d.completionUrl)}" style="background:${esc(brandColor)};color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;display:inline-block">Accept job &amp; update status</a></p>`
          : ""
      }
      <p style="margin:20px 0 0;font-size:13px;color:#334155;white-space:pre-wrap">${esc(d.signOff)}</p>
      ${d.contactLines.length ? `<p style="margin:8px 0 0;font-size:12px;color:#64748b;white-space:pre-wrap">${esc(d.contactLines.join("\n"))}</p>` : ""}
    </div>
  </div></body></html>`;
}

/** Placeholder keys available in provider-customised templates. */
export type ProviderTemplateVarMap = Record<string, string>;

/** Replaces {{placeholder}} tokens; unknown tokens are stripped. */
export function renderProviderTemplateText(tpl: string, vars: ProviderTemplateVarMap): string {
  return tpl
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) => vars[key.toLowerCase()] ?? "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Builds the placeholder map for a referral job. */
export function providerTemplateVars(d: ProviderJobDetails): ProviderTemplateVarMap {
  return {
    provider_name: d.providerContact,
    provider_contact: d.providerContact,
    reference: d.reference,
    title: d.title,
    description: d.description ? `Issue description:\n${d.description}` : "",
    category: human(d.category),
    priority: human(d.priority),
    status: human(d.status),
    building: d.building ?? "—",
    room_or_area: d.roomOrArea ?? "—",
    reporter_name: d.reporterName ?? "—",
    due_at: formatDue(d.dueAt),
    logged_at: d.loggedAt ? new Date(d.loggedAt).toLocaleString("en-ZA") : "—",
    notes: d.notes ? `Notes for you: ${d.notes}` : "",
    completion_url: d.completionUrl ?? "",
    sender_name: d.senderName,
    sign_off: d.signOff,
  };
}

/** Wraps a custom plain-text message in the branded email shell. */
export function buildCustomHtml(text: string, brandColor: string, contactLines: string[]): string {
  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:620px;margin:0 auto;padding:24px">
    <div style="border-top:4px solid ${esc(brandColor)};border-radius:6px;border:1px solid #e2e8f0;padding:20px">
      <p style="margin:0;font-size:14px;color:#0f172a;white-space:pre-wrap">${esc(text)}</p>
      ${contactLines.length ? `<p style="margin:16px 0 0;font-size:12px;color:#64748b;white-space:pre-wrap">${esc(contactLines.join("\n"))}</p>` : ""}
    </div>
  </div></body></html>`;
}
