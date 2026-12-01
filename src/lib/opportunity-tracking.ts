import { supabase } from "@/integrations/supabase/client";

const SESSION_KEY = "gl_opp_session";
const SEEN_KEY = "gl_opp_seen";

/** Stable anonymous session id so repeat views by one visitor count once. */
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

async function record(opportunityId: string, eventType: "view" | "click") {
  try {
    const { data } = await supabase.auth.getUser();
    await supabase.from("opportunity_events").insert({
      opportunity_id: opportunityId,
      event_type: eventType,
      user_id: data.user?.id ?? null,
      session_id: sessionId(),
      referrer: typeof document !== "undefined" ? document.referrer || null : null,
    });
  } catch {
    // analytics must never break the page
  }
}

/** Record a detail-page view, at most once per opportunity per browser session. */
export function trackOpportunityView(opportunityId: string) {
  if (typeof window === "undefined") return;
  try {
    const seen = JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? "[]") as string[];
    if (seen.includes(opportunityId)) return;
    window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, opportunityId]));
  } catch {
    // ignore storage failures and still record
  }
  void record(opportunityId, "view");
}

/** Record an "Apply"/outbound click. */
export function trackOpportunityClick(opportunityId: string) {
  void record(opportunityId, "click");
}

const IMPRESSED_KEY = "gl_opp_impressed";

/**
 * Record listing impressions (cards rendered in a results / matches list),
 * deduped per browser session so one visitor scrolling counts once.
 */
export async function trackOpportunityImpressions(opportunityIds: string[]) {
  if (typeof window === "undefined" || opportunityIds.length === 0) return;
  let fresh = Array.from(new Set(opportunityIds.filter(Boolean)));
  try {
    const seen = JSON.parse(window.sessionStorage.getItem(IMPRESSED_KEY) ?? "[]") as string[];
    fresh = fresh.filter((id) => !seen.includes(id));
    if (fresh.length === 0) return;
    window.sessionStorage.setItem(IMPRESSED_KEY, JSON.stringify([...seen, ...fresh]));
  } catch {
    // ignore storage failures and still record
  }
  try {
    const { data } = await supabase.auth.getUser();
    const sid = sessionId();
    await supabase.from("opportunity_events").insert(
      fresh.map((id) => ({
        opportunity_id: id,
        event_type: "impression",
        user_id: data.user?.id ?? null,
        session_id: sid,
        referrer: typeof document !== "undefined" ? document.referrer || null : null,
      })),
    );
  } catch {
    // analytics must never break the page
  }
}
