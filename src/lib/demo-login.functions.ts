import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

export const DEMO_LOGIN_ACCOUNTS = {
  housing: { label: "Student Housing", email: "uvu.housing@demo.grow-link.co.za" },
  finance: { label: "Finance", email: "uvu.finance@demo.grow-link.co.za" },
  landlord: { label: "Landlord", email: "lowveld.landlord@demo.grow-link.co.za" },
  student: { label: "Student", email: "uvu.student@demo.grow-link.co.za" },
} as const;

export type DemoLoginAccount = keyof typeof DEMO_LOGIN_ACCOUNTS;

function isDemoLoginAccount(value: unknown): value is DemoLoginAccount {
  return typeof value === "string" && Object.hasOwn(DEMO_LOGIN_ACCOUNTS, value);
}

/**
 * Starts a session only for the explicitly listed fictional demo accounts.
 * Real user accounts can never be selected through this public endpoint.
 */
export const createDemoLogin = createServerFn({ method: "POST" })
  .inputValidator((input: { account: DemoLoginAccount }) => {
    if (!input || !isDemoLoginAccount(input.account)) throw new Error("Choose a demo portal.");
    return { account: input.account };
  })
  .handler(async ({ data }) => {
    setResponseHeader("cache-control", "no-store");
    const account = DEMO_LOGIN_ACCOUNTS[data.account];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: account.email,
    });
    const token = link?.properties?.email_otp;
    if (error || !token) throw new Error("The demo portal is temporarily unavailable. Please use the sign-in form.");
    return { email: account.email, token };
  });
