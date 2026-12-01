import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export const getPayOnboardingChecklist = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { getPayOnboarding } = await import("@/lib/pay-onboarding.server");
    return getPayOnboarding(context as any);
  });
