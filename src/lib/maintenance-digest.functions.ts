import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type DigestSettingsDTO = {
  frequency: "off" | "weekly" | "monthly";
  emailEnabled: boolean;
  inAppEnabled: boolean;
  extraRecipients: string[];
  windowMonths: number;
  lastSentAt: string | null;
  nextDueAt: string | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Read the signed-in account's maintenance digest schedule. */
export const getDigestSettings = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<DigestSettingsDTO> => {
    const { data } = await context.supabase
      .from("maintenance_digest_settings")
      .select(
        "frequency, email_enabled, in_app_enabled, extra_recipients, window_months, last_sent_at, next_due_at",
      )
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    return {
      frequency: (data?.frequency as DigestSettingsDTO["frequency"]) ?? "off",
      emailEnabled: data?.email_enabled ?? true,
      inAppEnabled: data?.in_app_enabled ?? true,
      extraRecipients: data?.extra_recipients ?? [],
      windowMonths: data?.window_months ?? 6,
      lastSentAt: data?.last_sent_at ?? null,
      nextDueAt: data?.next_due_at ?? null,
    };
  });

/** Save (or create) the signed-in account's digest schedule. */
export const saveDigestSettings = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      frequency: string;
      emailEnabled: boolean;
      inAppEnabled: boolean;
      extraRecipients: string[];
      windowMonths: number;
    }) => {
      const frequency = ["off", "weekly", "monthly"].includes(data.frequency)
        ? data.frequency
        : "off";
      const recipients = (data.extraRecipients ?? [])
        .map((r) => String(r).trim().toLowerCase())
        .filter((r) => EMAIL_RE.test(r))
        .slice(0, 10);
      return {
        frequency,
        emailEnabled: Boolean(data.emailEnabled),
        inAppEnabled: Boolean(data.inAppEnabled),
        extraRecipients: recipients,
        windowMonths: Math.min(24, Math.max(1, Number(data.windowMonths) || 6)),
      };
    },
  )
  .handler(async ({ context, data }) => {
    const { nextDueFrom } = await import("@/lib/maintenance-digest.server");
    const next = nextDueFrom(data.frequency, new Date());
    const { error } = await context.supabase.from("maintenance_digest_settings").upsert(
      {
        owner_user_id: context.userId,
        frequency: data.frequency,
        email_enabled: data.emailEnabled,
        in_app_enabled: data.inAppEnabled,
        extra_recipients: data.extraRecipients,
        window_months: data.windowMonths,
        next_due_at: next ? next.toISOString() : null,
      },
      { onConflict: "owner_user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true, nextDueAt: next ? next.toISOString() : null };
  });

/** Send the digest immediately to the signed-in account, without shifting the schedule. */
export const sendDigestNow = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { data: setting } = await context.supabase
      .from("maintenance_digest_settings")
      .select(
        "id, owner_user_id, frequency, email_enabled, in_app_enabled, extra_recipients, window_months",
      )
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    if (!setting) throw new Error("Save your digest preferences first.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendOwnerDigest } = await import("@/lib/maintenance-digest.server");
    // Caller can only ever target their own row, and the schedule is untouched.
    const result = await sendOwnerDigest(
      supabaseAdmin,
      { ...setting, owner_user_id: context.userId } as never,
      { schedule: false },
    );
    return result;
  });

export type DigestRun = {
  id: string;
  created_at: string;
  buildings_covered: number;
  open_issues: number;
  recipients: string[];
  channel: string;
  status: string;
  summary: string | null;
  error: string | null;
};

/** Recent digest deliveries for the signed-in account. */
export const listDigestRuns = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<DigestRun[]> => {
    const { data, error } = await context.supabase
      .from("maintenance_digest_runs")
      .select(
        "id, created_at, buildings_covered, open_issues, recipients, channel, status, summary, error",
      )
      .eq("owner_user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return (data ?? []) as DigestRun[];
  });
