/**
 * Connection settings for Amazon RDS / Aurora PostgreSQL.
 * Pure function (no connection is opened) so it can be unit tested.
 *
 *   DATABASE_SSL       "require" (default for remote hosts) | "verify" | "disable"
 *   DATABASE_SSL_CA    PEM text of the RDS CA bundle, used with "verify"
 *   DATABASE_POOL_MAX  max connections per server process (default 10)
 */
type EnvironmentSource = Record<string, string | undefined>;

export type PostgresConnectionOptions = {
  ssl: false | "require" | { rejectUnauthorized: true; ca?: string };
  max: number;
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    throw new Error("DATABASE_URL is not a valid connection URL");
  }
}

export function buildConnectionOptions(
  url: string,
  env: EnvironmentSource = process.env,
): PostgresConnectionOptions {
  const mode = (env.DATABASE_SSL ?? "").trim().toLowerCase();
  if (mode && !["require", "verify", "disable"].includes(mode)) {
    throw new Error('DATABASE_SSL must be "require", "verify" or "disable"');
  }
  const isLocal = LOCAL_HOSTS.has(hostOf(url));
  // Remote databases (RDS) always use TLS unless someone explicitly opts out.
  const effective = mode || (isLocal ? "disable" : "require");

  let ssl: PostgresConnectionOptions["ssl"] = false;
  if (effective === "require") ssl = "require";
  if (effective === "verify") {
    ssl = env.DATABASE_SSL_CA
      ? { rejectUnauthorized: true, ca: env.DATABASE_SSL_CA }
      : { rejectUnauthorized: true };
  }

  const poolMax = Number(env.DATABASE_POOL_MAX ?? 10);
  if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 100) {
    throw new Error("DATABASE_POOL_MAX must be a whole number from 1 to 100");
  }
  return { ssl, max: poolMax };
}
