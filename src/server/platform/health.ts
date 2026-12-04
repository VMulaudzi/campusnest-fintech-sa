/**
 * Health-check payload shared by the TanStack route (src/routes/api/health.ts)
 * and the Next.js route (src/app/api/health/route.ts).
 *
 * It only reports whether configuration is present — never a value — so it is
 * safe to expose publicly for load-balancer / Amplify monitoring.
 */
import { selectAuthProvider } from "@/server/auth/auth-provider";

export type HealthStatus = {
  ok: true;
  platform: string;
  database: "configured" | "not-configured";
  auth: "clerk-configured" | "cognito-configured" | "not-configured";
};

type EnvironmentSource = Record<string, string | undefined>;

export function getHealthStatus(
  platform: string,
  env: EnvironmentSource = process.env,
): HealthStatus {
  const provider = selectAuthProvider(env);
  return {
    ok: true,
    platform,
    database: env.DATABASE_URL ? "configured" : "not-configured",
    auth: provider === "none" ? "not-configured" : `${provider}-configured`,
  };
}
