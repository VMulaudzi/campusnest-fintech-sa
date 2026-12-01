/** Copy + HTML rendering for applicant status emails (no server-only imports). */

const BRAND = "#0f766e";

const COPY: Record<string, { label: string; headline: string; body: string }> = {
  submitted: {
    label: "Submitted",
    headline: "We've received your accommodation application",
    body: "Thanks for applying. Your application is now in the queue and will be screened shortly.",
  },
  under_review: {
    label: "Under review",
    headline: "Your application is under review",
    body: "Our housing team is reviewing your application and supporting documents. We'll be in touch as soon as a decision is made.",
  },
  approved: {
    label: "Approved",
    headline: "Good news — your application is approved",
    body: "You've been approved for student accommodation. The next step is placement into a room, and we'll email you again once that's confirmed.",
  },
  room_allocated: {
    label: "Room allocated",
    headline: "Your room has been allocated",
    body: "A room has been reserved for you. Log in to your portal to view your placement details and complete your move-in checklist.",
  },
  waitlisted: {
    label: "Waitlisted",
    headline: "You've been placed on the waiting list",
    body: "Your application meets our requirements but no room is available right now. You'll be contacted as soon as a space opens up.",
  },
  rejected: {
    label: "Not approved",
    headline: "An update on your accommodation application",
    body: "Unfortunately your application was not approved at this time.",
  },
  withdrawn: {
    label: "Withdrawn",
    headline: "Your application has been withdrawn",
    body: "This application is now closed. You're welcome to apply again in a future intake.",
  },
};

export function statusLabel(status: string) {
  return COPY[status]?.label ?? status.replaceAll("_", " ");
}

export function buildApplicationEmail(args: {
  status: string;
  studentName: string;
  accommodationName?: string | null;
  academicYear?: number | null;
  reason?: string | null;
  notes?: string | null;
  portalUrl: string;
}) {
  const copy = COPY[args.status] ?? {
    label: args.status,
    headline: "An update on your accommodation application",
    body: "Your application status has changed.",
  };
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const details: Array<[string, string]> = [];
  if (args.accommodationName) details.push(["Residence", args.accommodationName]);
  if (args.academicYear) details.push(["Academic year", String(args.academicYear)]);
  details.push(["Status", copy.label]);

  const reasonHtml = args.reason
    ? `<p style="margin:0 0 12px"><strong>Reason:</strong> ${esc(args.reason)}</p>`
    : "";
  const notesHtml = args.notes
    ? `<p style="margin:0 0 12px"><strong>Notes from the team:</strong><br/>${esc(args.notes).replace(/\n/g, "<br/>")}</p>`
    : "";

  const subject = `Grow-Link application update: ${copy.label}`;

  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
      <div style="background:${BRAND};padding:16px 24px;color:#ffffff;font-size:18px;font-weight:bold">Grow-Link Student Living</div>
      <div style="padding:24px">
        <h1 style="margin:0 0 12px;font-size:20px">${esc(copy.headline)}</h1>
        <p style="margin:0 0 12px">Hi ${esc(args.studentName)},</p>
        <p style="margin:0 0 16px">${esc(copy.body)}</p>
        ${reasonHtml}
        ${notesHtml}
        <table style="width:100%;border-collapse:collapse;margin:16px 0">
          ${details
            .map(
              ([k, v]) =>
                `<tr><td style="padding:6px 0;color:#6b7280;font-size:13px">${esc(k)}</td><td style="padding:6px 0;text-align:right;font-size:13px"><strong>${esc(v)}</strong></td></tr>`,
            )
            .join("")}
        </table>
        <a href="${esc(args.portalUrl)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">View my application</a>
        <p style="margin:20px 0 0;color:#6b7280;font-size:12px">This is an automated notification from Grow-Link.</p>
      </div>
    </div>
  </div></body></html>`;

  const text = [
    copy.headline,
    "",
    `Hi ${args.studentName},`,
    copy.body,
    args.reason ? `Reason: ${args.reason}` : "",
    args.notes ? `Notes: ${args.notes}` : "",
    ...details.map(([k, v]) => `${k}: ${v}`),
    "",
    args.portalUrl,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}
