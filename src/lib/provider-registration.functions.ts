import { createServerFn } from "@tanstack/react-start";

export type ProviderRegistrationInput = {
  name: string;
  trade: string;
  contactPerson: string;
  email: string;
  phone: string;
  serviceAreas?: string;
  about?: string;
  hourlyRate?: string;
  /** Password for the contractor's own Grow-Link login. */
  password?: string;
  /** Honeypot — must stay empty; only bots fill it in. */
  website?: string;
  /** Epoch ms when the form was rendered, used to reject instant submissions. */
  startedAt?: number;
};

/** Validate a service-provider registration submitted from /providers/register. */
export function validateProviderRegistration(
  input: ProviderRegistrationInput,
): ProviderRegistrationInput {
  const name = String(input?.name ?? "").trim();
  if (name.length < 2 || name.length > 160) throw new Error("Enter your company name.");
  const trade = String(input?.trade ?? "").trim();
  if (trade.length < 2 || trade.length > 120)
    throw new Error("Tell us what work you do (your trade).");
  const contactPerson = String(input?.contactPerson ?? "")
    .trim()
    .slice(0, 120);
  const email = String(input?.email ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200)
    throw new Error("Enter a valid email address.");
  const phone = String(input?.phone ?? "").trim();
  if (phone.replace(/\D/g, "").length < 9) throw new Error("Enter a contact number.");
  const serviceAreas = String(input?.serviceAreas ?? "")
    .trim()
    .slice(0, 300);
  const about = String(input?.about ?? "")
    .trim()
    .slice(0, 2000);
  const hourlyRate = String(input?.hourlyRate ?? "")
    .trim()
    .slice(0, 20);
  const website = String(input?.website ?? "")
    .trim()
    .slice(0, 200);
  const startedAt = Number(input?.startedAt ?? 0);
  const password = String(input?.password ?? "");
  if (password.length < 8 || password.length > 72)
    throw new Error("Choose a password of at least 8 characters.");
  return {
    name,
    trade,
    contactPerson,
    email,
    phone,
    serviceAreas,
    about,
    hourlyRate,
    password,
    website,
    startedAt,
  };
}

/** Public sign-up for contractors who want to work on Grow-Link residences. */
export const registerServiceProvider = createServerFn({ method: "POST" })
  .inputValidator(validateProviderRegistration)
  .handler(async ({ data }) => {
    // Honeypot / speed trap: pretend everything worked so bots learn nothing.
    if (data.website) return { ok: true as const, reference: null as string | null };
    if (data.startedAt && Date.now() - data.startedAt < 3000)
      return { ok: true as const, reference: null as string | null };

    const { enforceRateLimit } = await import("@/lib/rate-limit.server");
    await enforceRateLimit({
      scope: "provider_registration",
      actorUserId: "00000000-0000-0000-0000-000000000000",
      subject: data.email,
      actorLimit: 20,
      actorWindowMinutes: 60,
      subjectLimit: 3,
      subjectWindowMinutes: 60,
    });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Give the contractor their own login so they can manage the listing and upload documents.
    const { data: created, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.contactPerson || data.name },
    });
    if (authError || !created?.user) {
      const msg = String(authError?.message ?? "");
      if (/already|registered|exists/i.test(msg))
        throw new Error(
          "An account with this email already exists. Sign in and finish your listing there.",
        );
      throw new Error(msg || "We could not create your account. Please try again.");
    }

    const rate = Number(data.hourlyRate?.replace(/[^\d.]/g, ""));
    const { data: row, error } = await supabaseAdmin
      .from("service_providers")
      .insert({
        name: data.name,
        trade: data.trade,
        contact_person: data.contactPerson || null,
        email: data.email,
        phone: data.phone,
        service_areas: data.serviceAreas || null,
        about: data.about || null,
        hourly_rate: Number.isFinite(rate) && rate > 0 ? rate : null,
        is_active: false,
        is_directory_listed: true,
        registration_status: "pending",
        registered_at: new Date().toISOString(),
        account_user_id: created.user.id,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true as const, reference: `SP-${String(row.id).slice(0, 8).toUpperCase()}` };
  });
