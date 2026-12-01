export type SendTestReportInput = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Optional CSV attachment contents. */
  csv?: string;
  csvFilename?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateTestReportInput(input: SendTestReportInput): SendTestReportInput {
  const to = String(input?.to ?? "").trim().toLowerCase();
  const subject = String(input?.subject ?? "").trim();
  const html = String(input?.html ?? "");
  if (!EMAIL_RE.test(to) || to.length > 254) throw new Error("Enter a valid email address.");
  if (!subject || subject.length > 200) throw new Error("Subject must be 1–200 characters.");
  if (!html || html.length > 500_000) throw new Error("Report body is empty or too large.");
  return {
    to,
    subject,
    html,
    text: input.text ? String(input.text).slice(0, 20_000) : undefined,
    csv: input.csv ? String(input.csv).slice(0, 2_000_000) : undefined,
    csvFilename: (input.csvFilename ?? "report.csv").replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 80),
  };
}
