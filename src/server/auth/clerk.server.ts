import { verifyToken } from "@clerk/backend";
import { requireEnvironment } from "@/server/platform/environment";

export type PlatformPrincipal = {
  subject: string;
  email?: string;
  roles: string[];
};

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (!authorization?.toLowerCase().startsWith("bearer ")) return null;
  return authorization.slice(7).trim() || null;
}

export async function authenticateClerkRequest(request: Request): Promise<PlatformPrincipal | null> {
  const token = bearerToken(request);
  if (!token) return null;
  const secretKey = requireEnvironment("clerkSecretKey");
  const verified = await verifyToken(token, { secretKey });
  const metadata = verified as unknown as {
    sub?: string;
    email?: string;
    email_address?: string;
    roles?: unknown;
  };
  if (!metadata.sub) return null;
  return {
    subject: metadata.sub,
    email: metadata.email ?? metadata.email_address,
    roles: Array.isArray(metadata.roles)
      ? metadata.roles.filter((role): role is string => typeof role === "string")
      : [],
  };
}

export function requireClerkPrincipal(request: Request): Promise<PlatformPrincipal> {
  return authenticateClerkRequest(request).then((principal) => {
    if (!principal) throw new Error("Authentication required");
    return principal;
  });
}
