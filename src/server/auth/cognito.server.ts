import { CognitoJwtVerifier } from "aws-jwt-verify";
import { requireEnvironment, getPlatformEnvironment } from "@/server/platform/environment";
import type { PlatformPrincipal } from "@/server/auth/clerk.server";

/**
 * Amazon Cognito token verification.
 *
 * This only proves WHO the caller is (signature, issuer, expiry, app client).
 * It does not decide what they may do: every server operation must still check
 * role, ownership, institution and building scope against the database.
 * Cognito groups are copied into `roles` for convenience, never as the sole
 * authorization.
 */
type CognitoVerifier = Pick<ReturnType<typeof CognitoJwtVerifier.create>, "verify">;

let cachedVerifier: CognitoVerifier | undefined;

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (!authorization?.toLowerCase().startsWith("bearer ")) return null;
  return authorization.slice(7).trim() || null;
}

function defaultVerifier(): CognitoVerifier {
  if (!cachedVerifier) {
    cachedVerifier = CognitoJwtVerifier.create({
      userPoolId: requireEnvironment("cognitoUserPoolId"),
      clientId: requireEnvironment("cognitoClientId"),
      tokenUse: null, // accept the access token or the ID token from our app client
    });
  }
  return cachedVerifier;
}

/** Returns null for a missing, malformed, expired or wrongly-signed token. */
export async function authenticateCognitoToken(
  token: string,
  verifier: CognitoVerifier = defaultVerifier(),
): Promise<PlatformPrincipal | null> {
  try {
    const payload = (await verifier.verify(token)) as Record<string, unknown>;
    const subject = payload.sub;
    if (typeof subject !== "string" || !subject) return null;
    const groups = payload["cognito:groups"];
    return {
      subject,
      email: typeof payload.email === "string" ? payload.email : undefined,
      roles: Array.isArray(groups)
        ? groups.filter((group): group is string => typeof group === "string")
        : [],
    };
  } catch {
    return null;
  }
}

export async function authenticateCognitoRequest(
  request: Request,
  verifier?: CognitoVerifier,
): Promise<PlatformPrincipal | null> {
  const token = bearerToken(request);
  if (!token) return null;
  return authenticateCognitoToken(token, verifier);
}

export function cognitoSettingsForBrowser() {
  // Public identifiers only (pool and app client IDs are not secrets).
  const env = getPlatformEnvironment();
  return { userPoolId: env.cognitoUserPoolId, clientId: env.cognitoClientId, region: env.awsRegion };
}
