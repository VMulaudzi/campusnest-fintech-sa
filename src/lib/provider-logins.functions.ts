import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";

export type ProviderLoginResult = {
  providerId: string;
  name: string;
  email: string | null;
  status: "created" | "reset" | "linked" | "skipped";
  message: string;
};

const DEFAULT_PASSWORD = "Fulo1234";

type Input = { providerIds?: string[]; password?: string };

function validate(input: unknown): Input {
  const raw = (input ?? {}) as Input;
  const ids = Array.isArray(raw.providerIds)
    ? raw.providerIds.filter((v): v is string => typeof v === "string").slice(0, 200)
    : [];
  if (ids.length === 0) {
    throw new Error("Choose which contractors to set up first.");
  }
  const password =
    typeof raw.password === "string" && raw.password.length >= 8 ? raw.password : DEFAULT_PASSWORD;
  return { providerIds: ids, password };
}

/**
 * Give service providers (contractors) their own sign-in using the email on
 * their record. Portfolio admins only. Existing accounts get their password
 * reset and their listing linked, so nobody ends up with two accounts.
 */
export const createProviderLogins = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator(validate)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = await authenticateSessionContext(context);
    const roles = await Promise.all(
      (["super_admin", "campus_admin", "manager"] as const).map((r) =>
        supabase.rpc("has_role", { _user_id: userId, _role: r }),
      ),
    );
    if (!roles.some((r) => r.data === true)) {
      throw new Error("Only Grow-Link admins can set up service provider logins.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: providers, error } = await supabaseAdmin
      .from("service_providers")
      .select("id, name, email, account_user_id")
      .in("id", data.providerIds ?? []);
    if (error) throw new Error(error.message);

    const password = data.password ?? DEFAULT_PASSWORD;
    const results: ProviderLoginResult[] = [];

    for (const p of providers ?? []) {
      const email = (p.email ?? "").trim().toLowerCase();
      if (!email) {
        results.push({
          providerId: p.id,
          name: p.name,
          email: null,
          status: "skipped",
          message: "No email on this provider yet — add one first.",
        });
        continue;
      }

      let userIdForProvider: string | null = null;
      let status: ProviderLoginResult["status"] = "created";

      const created = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: p.name },
      });
      if (created.data?.user) {
        userIdForProvider = created.data.user.id;
      } else {
        // Account already exists — find it and reset the password instead.
        const link = await supabaseAdmin.auth.admin.generateLink({ type: "recovery", email });
        const existingId = link.data?.user?.id ?? null;
        if (!existingId) {
          results.push({
            providerId: p.id,
            name: p.name,
            email,
            status: "skipped",
            message: created.error?.message ?? "Could not create this login.",
          });
          continue;
        }
        const upd = await supabaseAdmin.auth.admin.updateUserById(existingId, {
          password,
          email_confirm: true,
        });
        if (upd.error) {
          results.push({
            providerId: p.id,
            name: p.name,
            email,
            status: "skipped",
            message: upd.error.message,
          });
          continue;
        }
        userIdForProvider = existingId;
        status = p.account_user_id === existingId ? "reset" : "linked";
      }

      await supabaseAdmin
        .from("service_providers")
        .update({
          account_user_id: userIdForProvider,
          registration_status: "approved",
          is_active: true,
        })
        .eq("id", p.id);

      // Contractors get NO landlord role: their access comes only from being
      // linked to this service_providers record (contractor portal).
      // Mark them as onboarded so they skip the student wizard.
      await supabaseAdmin
        .from("profiles")
        .update({ onboarded_at: new Date().toISOString() })
        .eq("id", userIdForProvider)
        .is("onboarded_at", null);

      results.push({
        providerId: p.id,
        name: p.name,
        email,
        status,
        message:
          status === "created"
            ? "Login created."
            : status === "reset"
              ? "Password reset for the existing account."
              : "Existing account linked and password reset.",
      });
    }

    return { results };
  });
