import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { analyticsAllowed, subscribeConsent } from "@/lib/cookie-consent";

/**
 * Privacy-safe product analytics: page views + sessions, no PII.
 * A "session" is a browser tab-session id; a returning user is one whose
 * signed-in id appears on more than one calendar day.
 */
const SESSION_KEY = "gl_usage_session";

function sessionId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function device(): string {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}

/** Strip UUIDs / numeric ids so paths group cleanly in reports. */
function normalizePath(path: string): string {
  return path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "/:id")
    .replace(/\/\d+(?=\/|$)/g, "/:id");
}

const COUNTRY_KEY = "gl_usage_country";
async function country(): Promise<string | null> {
  try {
    const cached = window.sessionStorage.getItem(COUNTRY_KEY);
    if (cached !== null) return cached || null;
    const { getVisitorCountry } = await import("@/lib/visitor-country.functions");
    const r = await getVisitorCountry();
    window.sessionStorage.setItem(COUNTRY_KEY, r.country ?? "");
    return r.country;
  } catch {
    return null;
  }
}

export async function recordUsageEvent(
  eventType: string,
  path?: string,
  meta?: Record<string, unknown>,
) {
  if (typeof window === "undefined") return;
  // Hard gate: no analytics without explicit cookie consent.
  if (!analyticsAllowed()) return;
  try {
    const [{ data }, ctry] = await Promise.all([supabase.auth.getUser(), country()]);
    await supabase.from("usage_events").insert({
      event_type: eventType,
      path: normalizePath(path ?? window.location.pathname),
      session_id: sessionId(),
      user_id: data.user?.id ?? null,
      referrer: document.referrer || null,
      device: device(),
      country: ctry,
      meta: (meta ?? {}) as never,
    });
  } catch {
    // analytics must never break the page
  }
}

/** Records one page_view per route change, only once consent is granted. */
export function useUsageTracker() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    setAllowed(analyticsAllowed());
    return subscribeConsent(() => setAllowed(analyticsAllowed()));
  }, []);

  useEffect(() => {
    if (!allowed) return;
    void recordUsageEvent("page_view", pathname);
  }, [pathname, allowed]);
}
