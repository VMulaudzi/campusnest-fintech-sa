import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  BuildingSpeed,
  InternetDashboard,
  Satisfaction,
  SpeedRating,
  SpeedTestInput,
  SpeedTestRow,
} from "@/lib/internet-speed.server";

export type { BuildingSpeed, InternetDashboard, Satisfaction, SpeedRating, SpeedTestRow };
export type { HistoryRow, SpeedHistory } from "@/lib/internet-speed.server";

const num = (v: unknown): number | null => {
  const parsed = Number(v);
  return v == null || v === "" || !Number.isFinite(parsed) ? null : parsed;
};

/** Save one speed test for a residence the caller lives in or manages. */
export const saveSpeedTest = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: SpeedTestInput) => ({
    accommodationId: String(data.accommodationId ?? ""),
    roomId: data.roomId ? String(data.roomId) : null,
    downloadMbps: Number(data.downloadMbps),
    uploadMbps: num(data.uploadMbps),
    latencyMs: num(data.latencyMs),
    jitterMs: num(data.jitterMs),
    packetLossPct: num(data.packetLossPct),
    connectionType: (["wifi", "ethernet", "mobile"] as const).includes(data.connectionType as never)
      ? (data.connectionType as "wifi" | "ethernet" | "mobile")
      : ("wifi" as const),
    locationNote: data.locationNote ? String(data.locationNote).slice(0, 300) : null,
    deviceLabel: data.deviceLabel ? String(data.deviceLabel).slice(0, 200) : null,
    networkProvider: data.networkProvider ? String(data.networkProvider).slice(0, 120) : null,
    wifiSsid: data.wifiSsid ? String(data.wifiSsid).slice(0, 120) : null,
    accessPoint: data.accessPoint ? String(data.accessPoint).slice(0, 120) : null,
    testerRole: (["student", "provider", "staff"] as const).includes(data.testerRole as never)
      ? (data.testerRole as "student" | "provider" | "staff")
      : ("student" as const),
    source: data.source === "manual" ? ("manual" as const) : ("in_app" as const),
    satisfaction: (["excellent", "good", "poor"] as const).includes(data.satisfaction as never)
      ? (data.satisfaction as "excellent" | "good" | "poor")
      : null,
    screenshotPath: typeof data.screenshotPath === "string" ? data.screenshotPath.slice(0, 300) : null,
  }))
  .handler(async ({ context, data }) => {
    const { recordSpeedTest } = await import("@/lib/internet-speed.server");
    return recordSpeedTest(context.supabase, context.userId, data);
  });

/** Where the signed-in student lives, plus their own past results. */
export const getMyInternetView = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { getMyResidence, listMyTests } = await import("@/lib/internet-speed.server");
    const [residence, tests] = await Promise.all([
      getMyResidence(context.supabase, context.userId),
      listMyTests(context.supabase, context.userId),
    ]);
    return { residence, tests };
  });

/** Residences the caller may test (their own portfolio or institution). */
export const getTestableBuildings = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { listTestableBuildings } = await import("@/lib/internet-speed.server");
    return listTestableBuildings(context.supabase);
  });

/** Internet performance per building, scoped to what the caller may see. */
export const getInternetDashboard = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { days?: number }) => ({
    days: Math.min(365, Math.max(7, Number(data?.days ?? 90))),
  }))
  .handler(async ({ context, data }): Promise<InternetDashboard> => {
    const { buildInternetDashboard } = await import("@/lib/internet-speed.server");
    return buildInternetDashboard(context.supabase, data.days);
  });

export type { SpeedAlert, SpeedTarget } from "@/lib/internet-speed.server";

export const listInternetTargets = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { listSpeedTargets } = await import("@/lib/internet-speed.server");
    return listSpeedTargets(context.supabase);
  });

export const saveInternetTarget = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    accommodationId?: string | null;
    targetDownloadMbps: number;
    intervalMinutes: number;
    minTests?: number;
    isActive?: boolean;
    notes?: string | null;
  }) => ({
    accommodationId: data.accommodationId ? String(data.accommodationId) : null,
    targetDownloadMbps: Number(data.targetDownloadMbps),
    intervalMinutes: Math.round(Number(data.intervalMinutes)),
    minTests: data.minTests == null ? 1 : Math.round(Number(data.minTests)),
    isActive: data.isActive !== false,
    notes: data.notes ? String(data.notes).slice(0, 300) : null,
  }))
  .handler(async ({ context, data }) => {
    const { saveSpeedTarget } = await import("@/lib/internet-speed.server");
    return saveSpeedTarget(context.supabase, context.userId, data);
  });

export const removeInternetTarget = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { id: string }) => ({ id: String(data.id) }))
  .handler(async ({ context, data }) => {
    const { deleteSpeedTarget } = await import("@/lib/internet-speed.server");
    return deleteSpeedTarget(context.supabase, data.id);
  });

export const checkInternetAlerts = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { lookbackHours?: number }) => ({
    lookbackHours: Math.min(720, Math.max(1, Number(data?.lookbackHours ?? 168))),
  }))
  .handler(async ({ context, data }) => {
    const { evaluateSpeedAlerts } = await import("@/lib/internet-speed.server");
    return evaluateSpeedAlerts(context.supabase, data.lookbackHours);
  });

export const listInternetAlerts = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { status?: "open" | "resolved" | "all"; days?: number }) => ({
    status: data?.status ?? "open",
    days: Math.min(365, Math.max(1, Number(data?.days ?? 90))),
  }))
  .handler(async ({ context, data }) => {
    const { listSpeedAlerts } = await import("@/lib/internet-speed.server");
    return listSpeedAlerts(context.supabase, data);
  });

export const resolveInternetAlert = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { id: string; note?: string | null }) => ({
    id: String(data.id),
    note: data.note ? String(data.note).slice(0, 300) : null,
  }))
  .handler(async ({ context, data }) => {
    const { resolveSpeedAlert } = await import("@/lib/internet-speed.server");
    return resolveSpeedAlert(context.supabase, context.userId, data.id, data.note);
  });

export type { SpeedTrend, TrendBucket, TrendGranularity } from "@/lib/internet-speed.server";

/** Average download and upload grouped by hour, day, week or month. */
export const getInternetTrend = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    from: string;
    to: string;
    granularity?: "hour" | "day" | "week" | "month";
    accommodationId?: string | null;
    target?: number;
  }) => ({
    from: new Date(String(data.from)).toISOString(),
    to: new Date(String(data.to)).toISOString(),
    granularity: (["hour", "day", "week", "month"] as const).includes(data.granularity as never)
      ? (data.granularity as "hour" | "day" | "week" | "month")
      : ("day" as const),
    accommodationId: data.accommodationId ? String(data.accommodationId) : null,
    target: data.target == null ? undefined : Number(data.target),
  }))
  .handler(async ({ context, data }) => {
    const { buildSpeedTrend } = await import("@/lib/internet-speed.server");
    return buildSpeedTrend(context.supabase, data);
  });

export type { AlertLogEntry, WifiAggregation, WifiAggregateRow } from "@/lib/internet-speed.server";

/** Every checking window in the period, including near misses. */
export const getInternetAlertLog = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { days?: number; accommodationId?: string | null; state?: "all" | "breached" | "near" }) => ({
    days: Math.min(365, Math.max(1, Number(data?.days ?? 30))),
    accommodationId: data?.accommodationId ? String(data.accommodationId) : null,
    state: (["all", "breached", "near"] as const).includes(data?.state as never)
      ? (data!.state as "all" | "breached" | "near")
      : ("all" as const),
  }))
  .handler(async ({ context, data }) => {
    const { buildAlertLog } = await import("@/lib/internet-speed.server");
    return buildAlertLog(context.supabase, data);
  });

/** Average upload/download and poor/fast rates per WiFi network and access point. */
export const getWifiAggregation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    from: string;
    to: string;
    granularity?: "hour" | "day" | "week" | "month";
    accommodationId?: string | null;
    target?: number;
  }) => ({
    from: new Date(String(data.from)).toISOString(),
    to: new Date(String(data.to)).toISOString(),
    granularity: (["hour", "day", "week", "month"] as const).includes(data.granularity as never)
      ? (data.granularity as "hour" | "day" | "week" | "month")
      : ("day" as const),
    accommodationId: data.accommodationId ? String(data.accommodationId) : null,
    target: data.target == null ? undefined : Number(data.target),
  }))
  .handler(async ({ context, data }) => {
    const { buildWifiAggregation } = await import("@/lib/internet-speed.server");
    return buildWifiAggregation(context.supabase, data);
  });

/** Saved tests between two dates — housing/provider history and student reports. */
export const getSpeedTestHistory = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    from: string;
    to: string;
    accommodationId?: string | null;
    studentOnly?: boolean;
    target?: number;
  }) => ({
    from: new Date(String(data.from)).toISOString(),
    to: new Date(String(data.to)).toISOString(),
    accommodationId: data.accommodationId ? String(data.accommodationId) : null,
    studentOnly: Boolean(data.studentOnly),
    target: data.target == null ? undefined : Number(data.target),
  }))
  .handler(async ({ context, data }) => {
    const { buildSpeedHistory } = await import("@/lib/internet-speed.server");
    return buildSpeedHistory(context.supabase, { ...data, userId: context.userId });
  });
