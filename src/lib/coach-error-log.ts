import { supabase } from "@/integrations/supabase/client";

export type CoachErrorStage = "load_conversation" | "load_messages" | "send_message";

const PERMISSION_HINTS = [
  "permission denied",
  "row-level security",
  "row level security",
  "not authorized",
  "unauthorized",
  "forbidden",
  "jwt",
  "sign in",
];

/** Postgrest-ish error shape without importing the type. */
type MaybePgError = {
  message?: unknown;
  code?: unknown;
  details?: unknown;
  hint?: unknown;
  status?: unknown;
};

export function describeCoachError(error: unknown) {
  const e = (error ?? {}) as MaybePgError;
  const message =
    error instanceof Error
      ? error.message
      : typeof e.message === "string"
        ? e.message
        : String(error ?? "Unknown error");
  const code =
    typeof e.code === "string" ? e.code : typeof e.status === "number" ? String(e.status) : null;
  const haystack = `${message} ${code ?? ""}`.toLowerCase();
  const isPermissionError =
    PERMISSION_HINTS.some((h) => haystack.includes(h)) ||
    code === "42501" ||
    code === "401" ||
    code === "403";
  return {
    message,
    code,
    isPermissionError,
    details: typeof e.details === "string" ? e.details : null,
    hint: typeof e.hint === "string" ? e.hint : null,
  };
}

/** Fire-and-forget: never let logging break the chat UI. */
export async function logCoachError(params: {
  stage: CoachErrorStage;
  error: unknown;
  conversationId?: string | null;
  context?: Record<string, unknown>;
}) {
  try {
    const info = describeCoachError(params.error);
    const { data: auth } = await supabase.auth.getUser();
    await supabase.from("coach_error_log" as never).insert({
      user_id: auth.user?.id ?? null,
      conversation_id: params.conversationId ?? null,
      stage: params.stage,
      error_message: info.message.slice(0, 2000),
      error_code: info.code,
      is_permission_error: info.isPermissionError,
      context: {
        ...(params.context ?? {}),
        details: info.details,
        hint: info.hint,
        path: typeof window !== "undefined" ? window.location.pathname : null,
      },
    } as never);
  } catch {
    // swallow — logging must never surface to the student
  }
}
