import { supabase } from "@/integrations/supabase/client";

/**
 * Analytics for the "Apply for accommodation" funnel:
 *   apply_click -> apply_signin_required -> apply_return_after_auth / apply_form_view
 *
 * Events are best-effort: a failure must never block the user's application.
 */
export type ApplyEvent =
  | "apply_click"
  | "apply_signin_required"
  | "apply_form_view"
  | "apply_return_after_auth"
  | "apply_submitted";

const SESSION_KEY = "gl_apply_session";
/** Set when a visitor clicks Apply, cleared once they reach the form. */
const PENDING_KEY = "gl_apply_pending";

function sessionId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    let id = window.localStorage.getItem(SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function readPending(): { source: string | null; signInRequired: boolean; at: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as { source: string | null; signInRequired: boolean; at: number }) : null;
  } catch {
    return null;
  }
}

function writePending(value: { source: string | null; signInRequired: boolean; at: number } | null) {
  try {
    if (value) window.localStorage.setItem(PENDING_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    /* storage unavailable */
  }
}

export async function recordApplyEvent(eventType: ApplyEvent, source?: string | null) {
  if (typeof window === "undefined") return;
  try {
    const { data } = await supabase.auth.getUser();
    await supabase.from("apply_funnel_events").insert({
      event_type: eventType,
      source: source ?? null,
      path: window.location.pathname,
      session_id: sessionId(),
      user_id: data.user?.id ?? null,
      referrer: typeof document !== "undefined" ? document.referrer || null : null,
    });
  } catch {
    // analytics must never break the page
  }
}

/** Call from every "Apply for accommodation" control. `source` identifies the surface. */
export function trackApplyClick(source: string) {
  writePending({ source, signInRequired: false, at: Date.now() });
  void recordApplyEvent("apply_click", source);
}

/** The apply route bounced the visitor to the sign-in wall. */
export function trackApplySignInRequired(source = "portal_signin_wall") {
  const pending = readPending();
  writePending({ source: pending?.source ?? source, signInRequired: true, at: pending?.at ?? Date.now() });
  void recordApplyEvent("apply_signin_required", pending?.source ?? source);
}

/**
 * The application form rendered. If the visitor had been sent to sign in first,
 * this also records that they made it back to the form after authenticating.
 */
export function trackApplyFormView() {
  const pending = readPending();
  void recordApplyEvent("apply_form_view", pending?.source ?? null);
  if (pending?.signInRequired) {
    void recordApplyEvent("apply_return_after_auth", pending.source ?? null);
  }
  writePending(null);
}

/** The application was successfully submitted. */
export function trackApplySubmitted(source?: string | null) {
  void recordApplyEvent("apply_submitted", source ?? null);
}
