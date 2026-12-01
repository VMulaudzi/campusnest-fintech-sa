/**
 * Cookie / tracking consent. Analytics only runs after an explicit "Accept".
 * Stored in localStorage so the choice persists across sessions.
 */
export type ConsentValue = "accepted" | "declined";

const KEY = "growlink.cookie-consent";
const EVENT = "growlink:cookie-consent";

export function getConsent(): ConsentValue | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === "accepted" || raw === "declined" ? raw : null;
  } catch {
    return null;
  }
}

export function analyticsAllowed(): boolean {
  return getConsent() === "accepted";
}

export function setConsent(value: ConsentValue) {
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
}

/** Clears the stored choice so the banner shows again. */
export function resetConsent() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* best-effort */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: null }));
}

export function subscribeConsent(cb: (value: ConsentValue | null) => void): () => void {
  const handler = () => cb(getConsent());
  window.addEventListener(EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
