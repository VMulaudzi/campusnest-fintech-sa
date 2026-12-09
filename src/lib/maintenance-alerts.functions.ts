import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type AlertSettingsDTO = {
  enabled: boolean;
  openThreshold: number;
  urgentThreshold: number;
  scoreThreshold: number;
  emailEnabled: boolean;
  inAppEnabled: boolean;
  extraRecipients: string[];
  cooldownHours: number;
  lastCheckedAt: string | null;
};

export type AlertEventDTO = {
  id: string;
  created_at: string;
  building_name: string;
  open_count: number;
  urgent_count: number;
  risk_score: number;
  breached: string[];
  channel: string;
  status: string;
  recipients: string[];
  error: string | null;
};

export type SpikePreview = {
  accommodationId: string;
  buildingName: string;
  total: number;
  open: number;
  urgent: number;
  riskScore: number;
  breached: string[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Read the signed-in account's maintenance spike alert thresholds. */
export const getAlertSettings = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<AlertSettingsDTO> => {
    const { data } = await context.supabase
      .from("maintenance_alert_settings")
      .select(
        "enabled, open_threshold, urgent_threshold, score_threshold, email_enabled, in_app_enabled, extra_recipients, cooldown_hours, last_checked_at",
      )
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    return {
      enabled: data?.enabled ?? false,
      openThreshold: data?.open_threshold ?? 5,
      urgentThreshold: data?.urgent_threshold ?? 2,
      scoreThreshold: data?.score_threshold ?? 60,
      emailEnabled: data?.email_enabled ?? true,
      inAppEnabled: data?.in_app_enabled ?? true,
      extraRecipients: data?.extra_recipients ?? [],
      cooldownHours: data?.cooldown_hours ?? 24,
      lastCheckedAt: data?.last_checked_at ?? null,
    };
  });

/** Save (or create) the signed-in account's alert thresholds. */
export const saveAlertSettings = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: Partial<AlertSettingsDTO>) => ({
    enabled: Boolean(data?.enabled),
    openThreshold: clampInt(data?.openThreshold, 1, 500, 5),
    urgentThreshold: clampInt(data?.urgentThreshold, 1, 500, 2),
    scoreThreshold: clampInt(data?.scoreThreshold, 1, 100, 60),
    emailEnabled: data?.emailEnabled !== false,
    inAppEnabled: data?.inAppEnabled !== false,
    cooldownHours: clampInt(data?.cooldownHours, 1, 720, 24),
    extraRecipients: (data?.extraRecipients ?? [])
      .map((r) => String(r).trim().toLowerCase())
      .filter((r) => EMAIL_RE.test(r))
      .slice(0, 10),
  }))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("maintenance_alert_settings").upsert(
      {
        owner_user_id: context.userId,
        enabled: data.enabled,
        open_threshold: data.openThreshold,
        urgent_threshold: data.urgentThreshold,
        score_threshold: data.scoreThreshold,
        email_enabled: data.emailEnabled,
        in_app_enabled: data.inAppEnabled,
        extra_recipients: data.extraRecipients,
        cooldown_hours: data.cooldownHours,
      },
      { onConflict: "owner_user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Score the caller's buildings against thresholds without sending anything. */
export const previewAlertSpikes = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (
      data:
        | { openThreshold?: number; urgentThreshold?: number; scoreThreshold?: number }
        | undefined,
    ) => ({
      openThreshold: clampInt(data?.openThreshold, 1, 500, 5),
      urgentThreshold: clampInt(data?.urgentThreshold, 1, 500, 2),
      scoreThreshold: clampInt(data?.scoreThreshold, 1, 100, 60),
    }),
  )
  .handler(
    async ({ context, data }): Promise<{ buildings: SpikePreview[]; spikes: SpikePreview[] }> => {
      const { evaluateBuildingSpikes } = await import("@/lib/maintenance-alerts.server");
      // Uses the caller's own client, so row-level security keeps this to their buildings.
      const res = await evaluateBuildingSpikes(context.supabase, context.userId, data);
      const strip = (b: SpikePreview): SpikePreview => ({
        accommodationId: b.accommodationId,
        buildingName: b.buildingName,
        total: b.total,
        open: b.open,
        urgent: b.urgent,
        riskScore: b.riskScore,
        breached: b.breached,
      });
      return { buildings: res.buildings.map(strip), spikes: res.spikes.map(strip) };
    },
  );

/** Run the alert check immediately for the signed-in account. */
export const runAlertCheckNow = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { data: setting } = await context.supabase
      .from("maintenance_alert_settings")
      .select(
        "id, owner_user_id, enabled, open_threshold, urgent_threshold, score_threshold, email_enabled, in_app_enabled, extra_recipients, cooldown_hours",
      )
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    if (!setting) throw new Error("Save your alert thresholds first.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runAlertsForOwner } = await import("@/lib/maintenance-alerts.server");
    // The caller can only ever target their own settings row.
    const res = await runAlertsForOwner(
      supabaseAdmin,
      { ...setting, owner_user_id: context.userId } as never,
      { ignoreCooldown: true },
    );
    return {
      checked: res.checked,
      alerted: res.alerted.map((a) => a.buildingName),
      emailed: res.emailed.length,
      inApp: res.inApp,
      status: res.status,
      error: res.error ?? null,
    };
  });

/** Recent alerts raised for the signed-in account. */
export const listAlertEvents = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<AlertEventDTO[]> => {
    const { data, error } = await context.supabase
      .from("maintenance_alert_events")
      .select(
        "id, created_at, building_name, open_count, urgent_count, risk_score, breached, channel, status, recipients, error",
      )
      .eq("owner_user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(15);
    if (error) throw new Error(error.message);
    return (data ?? []) as AlertEventDTO[];
  });
