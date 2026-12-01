/**
 * Server-only writer for the security audit trail (public.security_audit_log).
 *
 * Only ever called from server functions and server routes with the service
 * role — the table is readable by super admins and writable by the server.
 * Audit writes must never break the operation they describe, so every failure
 * is swallowed after being logged to the runtime console.
 */

export type SecurityAuditCategory = "auth" | "cron" | "escrow" | "email";

export type SecurityAuditEntry = {
  category: SecurityAuditCategory;
  action: string;
  outcome?: "success" | "failure" | "denied" | "error" | "skipped";
  actorId?: string | null;
  actorEmail?: string | null;
  subject?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  detail?: Record<string, unknown>;
};

export async function logSecurityEvent(entry: SecurityAuditEntry): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("security_audit_log").insert({
      category: entry.category,
      action: entry.action,
      outcome: entry.outcome ?? "success",
      actor_id: entry.actorId ?? null,
      actor_email: entry.actorEmail ? entry.actorEmail.trim().toLowerCase() : null,
      subject: entry.subject ?? null,
      ip: entry.ip ?? null,
      user_agent: entry.userAgent ?? null,
      detail: (entry.detail ?? {}) as never,
    });
  } catch (err) {
    console.error("security audit write failed", entry.category, entry.action, err);
  }
}

/** Pull caller network metadata off an incoming request (cron/webhook routes). */
export function requestAuditMeta(request: Request) {
  const h = request.headers;
  const ip =
    h.get("cf-connecting-ip") ??
    (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ??
    null;
  return { ip: ip || null, userAgent: h.get("user-agent") };
}

/**
 * Shared guard for `/api/public/cron/*` endpoints: fails closed when
 * CRON_SECRET is unset, rejects a wrong/missing secret, and audits every
 * outcome. Returns a Response to send back, or null when the caller is
 * authorised.
 */
export async function guardCronRequest(
  request: Request,
  job: string,
): Promise<Response | null> {
  const meta = requestAuditMeta(request);
  const secret = process.env["CRON_SECRET"];
  if (!secret) {
    console.error("CRON_SECRET is not configured; refusing cron request");
    await logSecurityEvent({
      category: "cron",
      action: job,
      outcome: "error",
      subject: job,
      ...meta,
      detail: { reason: "cron_secret_not_configured", status: 503 },
    });
    return new Response("Cron endpoint not configured", { status: 503 });
  }
  const header = request.headers.get("x-cron-secret");
  if (header !== secret) {
    await logSecurityEvent({
      category: "cron",
      action: job,
      outcome: "denied",
      subject: job,
      ...meta,
      detail: { reason: header ? "invalid_secret" : "missing_secret", status: 401 },
    });
    return new Response("Unauthorized", { status: 401 });
  }
  await logSecurityEvent({
    category: "cron",
    action: job,
    outcome: "success",
    subject: job,
    ...meta,
    detail: { phase: "authorized" },
  });
  return null;
}

/** Record the result of an authorised cron run. */
export async function logCronResult(
  request: Request,
  job: string,
  ok: boolean,
  detail: Record<string, unknown> = {},
) {
  await logSecurityEvent({
    category: "cron",
    action: job,
    outcome: ok ? "success" : "error",
    subject: job,
    ...requestAuditMeta(request),
    detail: { phase: "completed", ...detail },
  });
}
