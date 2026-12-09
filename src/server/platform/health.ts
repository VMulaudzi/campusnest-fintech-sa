/**
 * Health-check payload shared by the TanStack route (src/routes/api/health.ts)
 * and the Next.js route (src/app/api/health/route.ts).
 *
 * It only reports whether configuration is present — never a value — so it is
 * safe to expose publicly for hosting-platform monitoring.
 */

export type HealthStatus = {
  ok: true;
  platform: string;
  database: "configured" | "not-configured";
  auth: "supabase-configured" | "not-configured";
};

type EnvironmentSource = Record<string, string | undefined>;

export function getHealthStatus(
  platform: string,
  env: EnvironmentSource = process.env,
): HealthStatus {
  const supabaseConfigured = Boolean(
    env.SUPABASE_URL && (env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY),
  );
  return {
    ok: true,
    platform,
    database: supabaseConfigured ? "configured" : "not-configured",
    auth: supabaseConfigured ? "supabase-configured" : "not-configured",
  };
}
