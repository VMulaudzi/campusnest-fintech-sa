import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { QrRequest } from "@/lib/pay-directives.server";

export type { QrRequest };

export const funderDirectRelease = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { directRelease } = await import("@/lib/pay-directives.server");
    return directRelease(context as any, data);
  });

export const createPayQrCode = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string }) => data)
  .handler(async ({ data, context }): Promise<QrRequest> => {
    const { issueQrCode } = await import("@/lib/pay-directives.server");
    return issueQrCode(context as any, data.authorizationId);
  });

export const readPayQrCode = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { token: string }) => data)
  .handler(async ({ data, context }): Promise<QrRequest> => {
    const { readQrRequest } = await import("@/lib/pay-directives.server");
    return readQrRequest(context as any, data.token);
  });

export const confirmPayQrCode = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { token: string }) => data)
  .handler(async ({ data, context }) => {
    const { confirmQrRequest } = await import("@/lib/pay-directives.server");
    return confirmQrRequest(context as any, data.token);
  });
