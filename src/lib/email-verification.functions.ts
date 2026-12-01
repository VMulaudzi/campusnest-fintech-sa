import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
});

/**
 * When email verification is disabled by env toggle, mark an account as
 * confirmed so an unconfirmed legacy/provider/student account can sign in.
 *
 * The caller must prove ownership of the account by supplying the correct
 * password. Implementation (and its security contract) lives in
 * `@/lib/email-verification.server`.
 */
export const confirmEmailForSignIn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }) => {
    const { confirmEmailForSignInImpl } = await import("@/lib/email-verification.server");
    const res = await confirmEmailForSignInImpl(data);
    return { confirmed: res.confirmed };
  });
