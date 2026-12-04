import { selectAuthProvider } from "@/server/auth/auth-provider";
import { authenticateClerkRequest, type PlatformPrincipal } from "@/server/auth/clerk.server";
import { authenticateCognitoRequest } from "@/server/auth/cognito.server";

/**
 * The one entry point server code should use to learn who is calling.
 * Switching identity provider is an AUTH_PROVIDER setting, not a code change
 * in every route.
 */
export async function authenticateRequest(request: Request): Promise<PlatformPrincipal | null> {
  const provider = selectAuthProvider();
  if (provider === "clerk") return authenticateClerkRequest(request);
  if (provider === "cognito") return authenticateCognitoRequest(request);
  throw new Error("No authentication provider is configured");
}

export async function requirePrincipal(request: Request): Promise<PlatformPrincipal> {
  const principal = await authenticateRequest(request);
  if (!principal) throw new Error("Authentication required");
  return principal;
}
