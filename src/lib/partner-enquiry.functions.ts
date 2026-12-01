import { createServerFn } from "@tanstack/react-start";
import { sendSesEmail } from "@/server/email/ses.server";

export type PartnerEnquiryInput = {
  name: string;
  email: string;
  institution: string;
  role?: string;
  studentCount?: string;
  message: string;
  /** Honeypot — must stay empty; only bots fill it in. */
  website?: string;
  /** Epoch ms when the form was rendered, used to reject instant submissions. */
  startedAt?: number;
};

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Validate a university partnership proposal submitted from /living/partners. */
export function validatePartnerEnquiry(input: PartnerEnquiryInput): PartnerEnquiryInput {
  const name = String(input?.name ?? "").trim();
  if (name.length < 2 || name.length > 120) throw new Error("Enter your full name.");
  const email = String(input?.email ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200)
    throw new Error("Enter a valid work email address.");
  const institution = String(input?.institution ?? "").trim();
  if (institution.length < 2 || institution.length > 160)
    throw new Error("Tell us which institution you represent.");
  const role = String(input?.role ?? "").trim().slice(0, 120);
  const studentCount = String(input?.studentCount ?? "").trim().slice(0, 40);
  const message = String(input?.message ?? "").trim();
  if (message.length < 10 || message.length > 4000)
    throw new Error("Add a short description of what you need (at least 10 characters).");
  const website = String(input?.website ?? "").trim().slice(0, 200);
  const startedAt = Number(input?.startedAt ?? 0);
  return { name, email, institution, role, studentCount, message, website, startedAt };
}

export const submitPartnerEnquiry = createServerFn({ method: "POST" })
  .inputValidator(validatePartnerEnquiry)
  .handler(async ({ data }) => {
    // Honeypot: pretend everything worked so bots do not learn they were caught.
    if (data.website) return { ok: true, emailed: false, reference: null as string | null };
    // Humans do not complete this form in under three seconds.
    if (data.startedAt && Date.now() - data.startedAt < 3000)
      throw new Error("That was a little too quick — please review your details and send again.");

    const {
      enforceAnonymousRateLimit,
      hashIdentifier,
      PARTNER_ENQUIRY_RATE_LIMIT,
    } = await import("@/lib/rate-limit.server");

    // The request store is not always available on the edge runtime; when it
    // is missing we fall back to the per-email limit rather than failing the
    // whole submission.
    let rawIp: string | null = null;
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const req = getRequest();
      rawIp =
        req?.headers.get("cf-connecting-ip") ||
        req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req?.headers.get("x-real-ip") ||
        null;
    } catch {
      rawIp = null;
    }

    if (rawIp) {
      await enforceAnonymousRateLimit({
        scope: "partner_enquiry_ip",
        key: `ip:${await hashIdentifier(rawIp)}`,
        limit: PARTNER_ENQUIRY_RATE_LIMIT.ipLimit,
        windowMinutes: PARTNER_ENQUIRY_RATE_LIMIT.ipWindowMinutes,
      });
    }
    await enforceAnonymousRateLimit({
      scope: "partner_enquiry_email",
      key: data.email,
      limit: PARTNER_ENQUIRY_RATE_LIMIT.emailLimit,
      windowMinutes: PARTNER_ENQUIRY_RATE_LIMIT.emailWindowMinutes,
      message:
        "We already have a recent proposal from this email address. We will be in touch shortly.",
    });

    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("The enquiry service is unavailable right now.");

    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
            h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });

    const detail = [
      data.studentCount ? `Students needing housing: ${data.studentCount}` : null,
      data.message,
    ]
      .filter(Boolean)
      .join("\n\n");

    // Generate the id up front so we can hand the sender a reference number
    // (anonymous submitters cannot read rows back out).
    const id = crypto.randomUUID();
    const reference = `GL-${id.slice(0, 8).toUpperCase()}`;

    const { error } = await supabase.from("contact_requests").insert({
      id,
      name: data.name,
      email: data.email,
      organization: data.institution,
      role: data.role || "University partnership enquiry",
      message: detail,
    });
    if (error) throw new Error("We could not save your proposal. Please try again.");

    // Notify the partnerships inbox. Failure here must not lose the submission.
    let emailed = false;
    const to = process.env["PARTNER_ENQUIRY_TO"] || "institution@grow-link.co.za";
    const html = `
        <h2 style="font-family:sans-serif">New university partnership proposal</h2>
        <table style="font-family:sans-serif;font-size:14px;border-collapse:collapse">
          <tr><td style="padding:4px 12px 4px 0"><b>Name</b></td><td>${esc(data.name)}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><b>Email</b></td><td>${esc(data.email)}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><b>Institution</b></td><td>${esc(data.institution)}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><b>Role</b></td><td>${esc(data.role || "—")}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><b>Students</b></td><td>${esc(data.studentCount || "—")}</td></tr>
        </table>
        <p style="font-family:sans-serif;font-size:14px;white-space:pre-wrap">${esc(data.message)}</p>
      `;
    try {
      await sendSesEmail({
        to: [to],
        subject: `University partnership proposal ${reference} — ${data.institution}`,
        text: "",
        html,
      });
      emailed = true;
    } catch {
      emailed = false;
    }

    return { ok: true, emailed, reference: reference as string | null };
  });
