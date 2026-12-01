import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { MerchantType, ScheduleInput } from "@/lib/pay-schedules.server";

export type { MerchantType, ScheduleInput };

export const savePayMerchant = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    id: string | null;
    name: string;
    merchantType: MerchantType;
    accommodationId: string | null;
    ownerUserId: string | null;
    contactName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    bankReference: string | null;
    status: string;
  }) => data)
  .handler(async ({ data, context }) => {
    const { saveMerchant } = await import("@/lib/pay-schedules.server");
    return saveMerchant(context as any, data);
  });

export const createPaySchedule = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: ScheduleInput) => data)
  .handler(async ({ data, context }) => {
    const { createSchedule } = await import("@/lib/pay-schedules.server");
    return createSchedule(context as any, data);
  });

export const setPayScheduleStatus = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { scheduleId: string; status: "active" | "paused" | "cancelled" }) => data)
  .handler(async ({ data, context }) => {
    const { setScheduleStatus } = await import("@/lib/pay-schedules.server");
    return setScheduleStatus(context as any, data.scheduleId, data.status);
  });

export const skipPayScheduleMonth = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { itemId: string; note: string }) => data)
  .handler(async ({ data, context }) => {
    const { skipScheduleItem } = await import("@/lib/pay-schedules.server");
    return skipScheduleItem(context as any, data.itemId, data.note);
  });

export const releasePayScheduleMonth = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { itemId: string }) => data)
  .handler(async ({ data, context }) => {
    const { releaseScheduleMonth } = await import("@/lib/pay-schedules.server");
    return releaseScheduleMonth(context as any, data.itemId);
  });
