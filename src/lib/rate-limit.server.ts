/**
 * Ad-hoc rate limiting backed by public.rate_limit_events.
 *
 * The platform has no built-in rate limiter, so sensitive endpoints record each
 * attempt and refuse once a rolling-window quota is exceeded. Server-only:
 * writes go through the service-role client.
 */

export type RateLimitRule = {
  /** Logical bucket, e.g. "provider_team_invite". */
  scope: string;
  /** Signed-in account making the request. */
  actorUserId: string;
  /** Target of the action (an email address) — capped separately to stop enumeration. */
  subject?: string | null;
  /** Max attempts per actor within actorWindowMinutes. */
  actorLimit: number;
  actorWindowMinutes: number;
  /** Max attempts against the same subject within subjectWindowMinutes. */
  subjectLimit?: number;
  subjectWindowMinutes?: number;
};

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/**
 * Throws when the caller has exceeded their quota. Every attempt (allowed or
 * blocked) is recorded so admins can spot brute-force / enumeration patterns.
 */
export async function enforceRateLimit(rule: RateLimitRule): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const subject = rule.subject ? rule.subject.trim().toLowerCase() : null;

  const record = async (blocked: boolean) => {
    try {
      await supabaseAdmin.from("rate_limit_events").insert({
        scope: rule.scope,
        actor_user_id: rule.actorUserId,
        subject,
        blocked,
      });
    } catch {
      // logging must never break the request
    }
  };

  const deny = async (message: string): Promise<never> => {
    await record(true);
    throw new Error(message);
  };

  let actorCount: number | null = null;
  try {
    const { count } = await supabaseAdmin
      .from("rate_limit_events")
      .select("id", { count: "exact", head: true })
      .eq("scope", rule.scope)
      .eq("actor_user_id", rule.actorUserId)
      .eq("blocked", false)
      .gte("created_at", minutesAgo(rule.actorWindowMinutes));
    actorCount = count ?? 0;
  } catch {
    // If the counter is unavailable we fail open rather than block real work.
    actorCount = null;
  }

  if (actorCount !== null && actorCount >= rule.actorLimit) {
    await deny(
      `Too many attempts. You can only do this ${rule.actorLimit} times per ${rule.actorWindowMinutes} minutes — please try again later.`,
    );
  }

  if (subject && rule.subjectLimit && rule.subjectWindowMinutes) {
    let subjectCount: number | null = null;
    try {
      const { count } = await supabaseAdmin
        .from("rate_limit_events")
        .select("id", { count: "exact", head: true })
        .eq("scope", rule.scope)
        .eq("subject", subject)
        .eq("blocked", false)
        .gte("created_at", minutesAgo(rule.subjectWindowMinutes));
      subjectCount = count ?? 0;
    } catch {
      subjectCount = null;
    }
    if (subjectCount !== null && subjectCount >= rule.subjectLimit) {
      await deny(
        "Too many attempts for this email address. Please wait a while before trying again.",
      );
    }
  }

  await record(false);
}

/** Moderate quotas for the provider team endpoints. */
export const PROVIDER_TEAM_RATE_LIMIT = {
  actorLimit: 10,
  actorWindowMinutes: 60,
  subjectLimit: 5,
  subjectWindowMinutes: 60,
} as const;

/**
 * Rate limit for public (unauthenticated) endpoints, keyed on an opaque
 * identifier such as a hashed IP or an email address. Fails open when the
 * counter cannot be read so genuine submissions are never lost.
 */
export async function enforceAnonymousRateLimit(opts: {
  scope: string;
  key: string;
  limit: number;
  windowMinutes: number;
  message?: string;
}): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const subject = opts.key.trim().toLowerCase().slice(0, 200);

  const record = async (blocked: boolean) => {
    try {
      await supabaseAdmin.from("rate_limit_events").insert({
        scope: opts.scope,
        actor_user_id: null,
        subject,
        blocked,
      });
    } catch {
      // never break the request on logging failures
    }
  };

  let count: number | null = null;
  try {
    const res = await supabaseAdmin
      .from("rate_limit_events")
      .select("id", { count: "exact", head: true })
      .eq("scope", opts.scope)
      .eq("subject", subject)
      .eq("blocked", false)
      .gte("created_at", minutesAgo(opts.windowMinutes));
    count = res.count ?? 0;
  } catch {
    count = null;
  }

  if (count !== null && count >= opts.limit) {
    await record(true);
    throw new Error(
      opts.message ??
        "You have sent this form a few times already. Please wait a little while before trying again.",
    );
  }

  await record(false);
}

/** Quotas for the public university partnership proposal form. */
export const PARTNER_ENQUIRY_RATE_LIMIT = {
  ipLimit: 5,
  ipWindowMinutes: 60,
  emailLimit: 3,
  emailWindowMinutes: 60,
} as const;

/** Hash an IP so we never store raw visitor addresses. */
export async function hashIdentifier(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(`grow-link:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 40);
}

