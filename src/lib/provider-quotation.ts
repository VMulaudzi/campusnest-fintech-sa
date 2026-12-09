/** Grow-Link management fee schedule — per building, per month (ZAR). */
export const FEE_TIERS: Array<{ maxStudents: number | null; fee: number; label: string }> = [
  { maxStudents: 50, fee: 400, label: "Under 50 students" },
  { maxStudents: 100, fee: 500, label: "Under 100 students" },
  { maxStudents: 200, fee: 700, label: "Under 200 students" },
  { maxStudents: 300, fee: 900, label: "Under 300 students" },
  { maxStudents: null, fee: 1000, label: "300+ students" },
];

export function feeForStudents(students: number): number {
  for (const tier of FEE_TIERS) {
    if (tier.maxStudents === null || students < tier.maxStudents) return tier.fee;
  }
  return 1000;
}

export function tierLabelForStudents(students: number): string {
  for (const tier of FEE_TIERS) {
    if (tier.maxStudents === null || students < tier.maxStudents) return tier.label;
  }
  return "300+ students";
}

export const rand = (n: number) =>
  `R${n.toLocaleString("en-ZA", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export type QuotationInput = {
  quoteNumber: string;
  companyName: string;
  propertyName: string;
  contactPerson?: string | null;
  students: number;
  monthlyFee: number;
  issuedOn: string;
  validUntil: string;
  portalUrl: string;
  notes?: string | null;
};

export function buildQuotationEmail(q: QuotationInput): {
  subject: string;
  html: string;
  text: string;
} {
  const annual = q.monthlyFee * 12;
  const subject = `Grow-Link quotation ${q.quoteNumber} — ${q.propertyName}`;

  const text = [
    `Hi ${q.contactPerson || q.companyName},`,
    "",
    `Good news — your application to have ${q.propertyName} managed on Grow-Link has been approved.`,
    "",
    `Quotation ${q.quoteNumber}`,
    `Issued: ${q.issuedOn}   Valid until: ${q.validUntil}`,
    `Property: ${q.propertyName} (${q.companyName})`,
    `Band: ${tierLabelForStudents(q.students)}`,
    `Management fee: ${rand(q.monthlyFee)} per building per month (${rand(annual)} per year)`,
    "",
    q.notes ? `Notes: ${q.notes}` : "",
    "Management of the property is only activated once you accept this quotation.",
    `Accept or ask questions here: ${q.portalUrl}`,
    "",
    "— The Grow-Link team",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;padding:24px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">
    <div style="background:#0f5132;color:#ffffff;padding:22px 26px">
      <div style="font-size:20px;font-weight:700;letter-spacing:.3px">Grow-Link</div>
      <div style="opacity:.85;font-size:13px">Student Living · Quotation ${q.quoteNumber}</div>
    </div>
    <div style="padding:26px">
      <p style="margin:0 0 14px">Hi ${escapeHtml(q.contactPerson || q.companyName)},</p>
      <p style="margin:0 0 18px">Your application to have <strong>${escapeHtml(q.propertyName)}</strong> managed on Grow-Link has been <strong>approved</strong>. Here is your quotation.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:18px">
        <tbody>
          ${row("Quotation no.", q.quoteNumber)}
          ${row("Issued", q.issuedOn)}
          ${row("Valid until", q.validUntil)}
          ${row("Provider", q.companyName)}
          ${row("Property", q.propertyName)}
          ${row("Capacity band", `${tierLabelForStudents(q.students)} (${q.students} students)`)}
        </tbody>
      </table>
      <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:18px;margin-bottom:18px">
        <div style="font-size:13px;color:#065f46">Management fee (per building)</div>
        <div style="font-size:28px;font-weight:700;color:#065f46">${rand(q.monthlyFee)}<span style="font-size:14px;font-weight:500"> / month</span></div>
        <div style="font-size:13px;color:#047857">${rand(annual)} per year, excl. VAT</div>
      </div>
      ${q.notes ? `<p style="margin:0 0 18px;font-size:14px"><strong>Notes:</strong> ${escapeHtml(q.notes)}</p>` : ""}
      <p style="margin:0 0 18px;font-size:14px">Management of the property is <strong>only activated once you accept this quotation</strong>. Reply to this email to accept, or sign in to your provider portal.</p>
      <a href="${q.portalUrl}" style="display:inline-block;background:#0f5132;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Open provider portal</a>
      <p style="margin:22px 0 0;font-size:12px;color:#64748b">This quotation is valid until ${q.validUntil}. Fees are quoted per building, per month.</p>
    </div>
  </div>
</body></html>`;

  return { subject, html, text };
}

function row(label: string, value: string) {
  return `<tr><td style="padding:7px 0;color:#64748b;width:42%">${escapeHtml(label)}</td><td style="padding:7px 0;font-weight:600">${escapeHtml(value)}</td></tr>`;
}

export function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}

export function makeQuoteNumber(applicationId: string, date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `GL-${y}${m}-${applicationId.slice(0, 6).toUpperCase()}`;
}

export function formatDate(d: Date) {
  return d.toLocaleDateString("en-ZA", { year: "numeric", month: "long", day: "numeric" });
}
