import { createMiddleware } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { supabase as browserSupabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type SessionTokenContext = { sessionToken?: unknown };

export type AuthenticatedSessionContext = {
  supabase: ReturnType<typeof createClient<Database>>;
  userId: string;
  claims: { email?: string; [key: string]: unknown };
};

async function getBrowserSessionToken() {
  let token = (await browserSupabase.auth.getSession()).data.session?.access_token ?? null;
  if (!token) {
    const refreshed = await browserSupabase.auth.refreshSession().catch(() => null);
    token = refreshed?.data.session?.access_token ?? null;
  }
  return token;
}

function createAuthenticatedClient(token: string) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("The service is not configured. Please try again later.");

  return createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}`, apikey: key } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Carries the browser session into a server-function handler without adding a
 * server middleware handoff. Use this for long-running functions on runtimes
 * where an awaited middleware `next()` can lose the Start request context.
 */
export const carrySessionToken = createMiddleware({ type: "function" }).client(async ({ next }) =>
  next({ sendContext: { sessionToken: await getBrowserSessionToken() } }),
);

/** Validate a token already carried into a server-function handler. */
export async function authenticateSessionContext(
  context: unknown,
): Promise<AuthenticatedSessionContext> {
  const token = (context as SessionTokenContext | undefined)?.sessionToken;
  if (typeof token !== "string" || token.split(".").length !== 3) {
    throw new Error("Please sign in again to continue.");
  }

  const supabase = createAuthenticatedClient(token);
  const { data, error } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string" || !userId) {
    throw new Error("Please sign in again to continue.");
  }

  return { supabase, userId, claims: data.claims as { email?: string; [key: string]: unknown } };
}

/**
 * Request-independent authentication for server functions.
 *
 * The generated `requireSupabaseAuth` reads the incoming request through
 * AsyncLocalStorage. Preview/edge workers can lose that store part-way through
 * a handler, which surfaces to people as "Something went wrong." even though
 * they are signed in. This middleware carries the session token in the
 * server-function context instead and validates it the same way, so it never
 * depends on the request store.
 */
export const requireSessionAuth = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    return next({ sendContext: { sessionToken: await getBrowserSessionToken() } });
  })
  .server(async ({ next, context }) => {
    const authenticated = await authenticateSessionContext(context);
    return next({ context: authenticated });
  });
