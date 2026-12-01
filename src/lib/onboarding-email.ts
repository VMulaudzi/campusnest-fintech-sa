/** Branded onboarding email content for newly provisioned accounts (client-safe, pure). */

export type OnboardingPersona = "student" | "provider";

export type OnboardingEmailInput = {
  persona: OnboardingPersona;
  /** Person or residence name shown in the greeting. */
  name: string;
  /** Sign-in username. */
  email: string;
  /** Temporary password (student number / cell number). */
  tempPassword: string;
  /** Absolute site origin, e.g. https://campusnest-fintech-sa.lovable.app */
  baseUrl: string;
};

const BRAND = "#1f7a4d";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The concrete next steps each persona must complete after their first sign-in. */
export function onboardingSteps(persona: OnboardingPersona): string[] {
  return persona === "student"
    ? [
        "Sign in and set your own password — your student number only works once.",
        "Complete your student profile: course, year of study and next-of-kin contacts.",
        "Add your funding details (bursary funder or self-funded) so we can process your placement.",
        "Check your accommodation application, allocation and room verification reports in the portal.",
        "Log any maintenance issue in your room straight from the portal.",
      ]
    : [
        "Sign in and set your own password — your cell number only works once.",
        "Complete your residence profile: contact details, rooms, bed numbers and facilities.",
        "Upload your accreditation documents and submit your application for review.",
        "Link your residence to the universities whose students you accommodate.",
        "Review incoming allocations and respond to maintenance requests for your building.",
      ];
}

export function onboardingSubject(persona: OnboardingPersona): string {
  return persona === "student"
    ? "Welcome to Grow-Link — finish setting up your student account"
    : "Welcome to Grow-Link — finish setting up your residence account";
}

export function onboardingEmailHtml(input: OnboardingEmailInput): string {
  const steps = onboardingSteps(input.persona)
    .map(
      (s, i) =>
        `<tr><td style="padding:6px 0;vertical-align:top;width:26px;color:${BRAND};font-weight:700">${i + 1}.</td><td style="padding:6px 0;color:#334155;font-size:14px;line-height:1.5">${escapeHtml(s)}</td></tr>`,
    )
    .join("");
  const signInUrl = `${input.baseUrl}/auth`;
  const intro =
    input.persona === "student"
      ? "Your Grow-Link student account is ready. It's already linked to your application, room allocation and verification records."
      : "Your Grow-Link provider account is ready. It's already linked to your residence, its rooms, allocations and maintenance requests.";

  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:600px;margin:0 auto;padding:24px">
    <p style="margin:0 0 4px;font-size:20px;font-weight:700;color:${BRAND}">Grow-Link</p>
    <h1 style="margin:0 0 12px;font-size:22px;color:#0f172a">Welcome, ${escapeHtml(input.name)}</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155">${escapeHtml(intro)}</p>
    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:16px">
      <p style="margin:0 0 6px;font-size:13px;color:#64748b">Your sign-in details</p>
      <p style="margin:0;font-size:14px;color:#0f172a"><strong>Username:</strong> ${escapeHtml(input.email)}</p>
      <p style="margin:4px 0 0;font-size:14px;color:#0f172a"><strong>Temporary password:</strong> ${escapeHtml(input.tempPassword)}</p>
      <p style="margin:8px 0 0;font-size:12px;color:#b45309">You'll be asked to choose your own password the first time you sign in.</p>
    </div>
    <p style="margin:0 0 8px;font-size:15px;font-weight:700;color:#0f172a">Next steps</p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:20px">${steps}</table>
    <a href="${signInUrl}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:700">Sign in and finish setup</a>
    <p style="margin:20px 0 0;font-size:12px;color:#94a3b8">If you didn't expect this email, please contact your Grow-Link administrator.</p>
  </div>
</body></html>`;
}

export function onboardingEmailText(input: OnboardingEmailInput): string {
  const steps = onboardingSteps(input.persona)
    .map((s, i) => `${i + 1}. ${s}`)
    .join("\n");
  return [
    `Welcome to Grow-Link, ${input.name}`,
    "",
    `Username: ${input.email}`,
    `Temporary password: ${input.tempPassword}`,
    "You'll be asked to choose your own password the first time you sign in.",
    "",
    "Next steps:",
    steps,
    "",
    `Sign in: ${input.baseUrl}/auth`,
  ].join("\n");
}
