/**
 * Health-check payload shared by the TanStack route (src/routes/api/health.ts)
 * and the Next.js route (src/app/api/health/route.ts).
 *
 * It only reports whether configuration is present — never a value — so it is
 * safe to expose publicly for load-balancer / Amplify monitoring.
 */
export type HealthStatus = {
  ok: true;
  platform: string;
  database: "configured" | "not-configured";
  auth: "clerk-configured" | "not-configured";
};

type EnvironmentSource = Record<string, string | undefined>;

export function getHealthStatus(
  platform: string,
  env: EnvironmentSource = process.env,
): HealthStatus {
  const configured = Boolean(
    env.DATABASE_URL && env.CLERK_SECRET_KEY && env.CLERK_PUBLISHABLE_KEY,
  );
  return {
    ok: true,
    platform,
    database: configured ? "configured" : "not-configured",
    auth: configured ? "clerk-configured" : "not-configured",
  };
}
