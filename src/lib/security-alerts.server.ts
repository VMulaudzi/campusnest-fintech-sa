// Server-only helper for raising suspicious-request alerts with the service role.
type PgLikeError = { code?: string | null; message?: string | null } | null | undefined;

type SuspiciousEventType =
  | "definer_function_denied"
  | "search_permission_denied"
  | "privileged_write_denied"
  | "other";

export async function recordSuspiciousRequest(params: {
  eventType: SuspiciousEventType;
  surface: string;
  path?: string | null;
  error?: PgLikeError;
  actorUserId?: string | null;
  actorEmail?: string | null;
  details?: Record<string, unknown>;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.rpc(
      "record_suspicious_request" as never,
      {
        _event_type: params.eventType,
        _surface: params.surface,
        _path: params.path ?? null,
        _error_code: params.error?.code ?? null,
        _error_message: params.error?.message ?? null,
        _actor_user_id: params.actorUserId ?? null,
        _actor_email: params.actorEmail ?? null,
        _details: (params.details ?? {}) as never,
      } as never,
    );
  } catch (e) {
    console.error("[security-alerts] failed to record suspicious request", e);
  }
}

export async function reportSearchPermissionDenied(params: {
  surface: string;
  path?: string | null;
  error?: PgLikeError;
  actorUserId?: string | null;
  actorEmail?: string | null;
  details?: Record<string, unknown>;
}) {
  await recordSuspiciousRequest({ ...params, eventType: "search_permission_denied" });
}

export async function reportDefinerFunctionDenied(params: {
  surface: string;
  path?: string | null;
  error?: PgLikeError;
  actorUserId?: string | null;
  actorEmail?: string | null;
  details?: Record<string, unknown>;
}) {
  await recordSuspiciousRequest({ ...params, eventType: "definer_function_denied" });
}
