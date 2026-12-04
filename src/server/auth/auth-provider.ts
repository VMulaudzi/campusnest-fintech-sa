/**
 * Which sign-in provider verifies requests: Clerk (current) or Amazon Cognito.
 *
 * Pure selection logic with no network access, so it is safe to import from
 * the health check. The actual token checks live in clerk.server.ts and
 * cognito.server.ts.
 */
export type AuthProviderName = "clerk" | "cognito" | "none";

type EnvironmentSource = Record<string, string | undefined>;

export function cognitoIsConfigured(env: EnvironmentSource): boolean {
  return Boolean(env.COGNITO_USER_POOL_ID && env.COGNITO_CLIENT_ID);
}

export function clerkIsConfigured(env: EnvironmentSource): boolean {
  return Boolean(env.CLERK_SECRET_KEY && env.CLERK_PUBLISHABLE_KEY);
}

/**
 * AUTH_PROVIDER wins when it names a provider that is fully configured.
 * If AUTH_PROVIDER is set but its provider is incomplete we return "none"
 * rather than silently falling back to a different identity system.
 * With AUTH_PROVIDER unset we keep today's behaviour: Clerk first, then Cognito.
 */
export function selectAuthProvider(env: EnvironmentSource = process.env): AuthProviderName {
  const requested = env.AUTH_PROVIDER?.trim().toLowerCase();
  if (requested === "cognito") return cognitoIsConfigured(env) ? "cognito" : "none";
  if (requested === "clerk") return clerkIsConfigured(env) ? "clerk" : "none";
  if (requested) return "none";
  if (clerkIsConfigured(env)) return "clerk";
  if (cognitoIsConfigured(env)) return "cognito";
  return "none";
}
