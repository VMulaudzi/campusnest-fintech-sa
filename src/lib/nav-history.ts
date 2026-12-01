import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";

/**
 * Persisted navigation history.
 *
 * - localStorage keeps the path stack, raw visit log and scroll offsets, so "Go back"
 *   survives a refresh, a new tab, and closing/reopening the browser entirely.
 * - localStorage also keeps the last visited *section* (e.g. /admin, /portal, /living), so a
 *   brand new tab — which has no router history at all — can still send the user back.
 */

const STACK_KEY = "gl.nav.stack";
const SECTION_KEY = "gl.nav.lastSection";
const RAW_KEY = "gl.nav.raw";
const MAX_STACK = 25;

/**
 * Intermediate auth screens. These are never useful "back" destinations: going back to
 * them either bounces the user forward again (already signed in) or re-triggers a login
 * redirect loop. We keep them out of the trail and avoid browser history.back() when the
 * previous real entry was one of them.
 *
 * Multi-step flows (SSO handoffs, MFA/OTP challenges, password reset and email
 * verification steps) are especially important to skip: each step pushes its own history
 * entry, so a plain history.back() would walk the user backwards *into* the middle of a
 * flow they already completed.
 */
const AUTH_PATH_PATTERNS = [
  // Core sign-in / sign-out / registration
  /^\/auth(\/|$)/,
  /^\/login(\/|$)/,
  /^\/logout(\/|$)/,
  /^\/signin(\/|$)/,
  /^\/sign-in(\/|$)/,
  /^\/signout(\/|$)/,
  /^\/sign-out(\/|$)/,
  /^\/signup(\/|$)/,
  /^\/sign-up(\/|$)/,
  /^\/register(\/|$)/,

  // Password + email verification steps
  /^\/reset-password(\/|$)/,
  /^\/forgot-password(\/|$)/,
  /^\/update-password(\/|$)/,
  /^\/new-password(\/|$)/,
  /^\/change-password(\/|$)/,
  /^\/password-reset(\/|$)/,
  /^\/verify-email(\/|$)/,
  /^\/confirm-email(\/|$)/,
  /^\/email-confirmed(\/|$)/,
  /^\/verify(\/|$)/,
  /^\/confirm(\/|$)/,

  // SSO / OAuth handoffs and callbacks
  /^\/sso(\/|$)/,
  /^\/saml(\/|$)/,
  /^\/oauth(\/|$)/,
  /^\/oidc(\/|$)/,
  /^\/consent(\/|$)/,
  /^\/authorize(\/|$)/,
  /^\/callback(\/|$)/,
  /(^|\/)callback$/,

  // MFA / step-up challenges
  /^\/mfa(\/|$)/,
  /^\/2fa(\/|$)/,
  /^\/otp(\/|$)/,
  /^\/totp(\/|$)/,
  /^\/challenge(\/|$)/,
  /^\/verify-otp(\/|$)/,
  /^\/verify-code(\/|$)/,
  /^\/magic-link(\/|$)/,
  /^\/enroll-mfa(\/|$)/,
];

/**
 * Query params that mark a page as a transient auth handoff even when the path itself
 * looks like a normal app route (e.g. `/portal?code=...` after an OAuth redirect).
 */
const AUTH_QUERY_KEYS = [
  "code",
  "access_token",
  "refresh_token",
  "token_hash",
  "error_code",
  "mfa_token",
  "saml_response",
];

/** True when a path is an auth / session screen we should never go "back" to. */
export function isAuthPath(pathname: string): boolean {
  if (!pathname) return false;
  const [pathPart, queryPart] = pathname.split("#")[0].split("?");
  if (AUTH_PATH_PATTERNS.some((re) => re.test(pathPart))) return true;
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    if (AUTH_QUERY_KEYS.some((k) => params.has(k))) return true;
  }
  return false;
}

/** Top-level areas we treat as "sections" for the cross-tab fallback. */
const SECTIONS = [
  "/admin",
  "/portal",
  "/living",
  "/pay",
  "/nexus",
  "/onboarding",
  "/start",
] as const;

function isBrowser() {
  return typeof window !== "undefined";
}

function readStack(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(STACK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function writeStack(stack: string[]) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STACK_KEY, JSON.stringify(stack.slice(-MAX_STACK)));
  } catch {
    /* storage unavailable (private mode / quota) — degrade silently */
  }
}

function sectionOf(pathname: string): string | null {
  return SECTIONS.find((s) => pathname === s || pathname.startsWith(`${s}/`)) ?? null;
}

/** Raw visit log (includes auth screens) — used to detect auth redirects. */
function readRaw(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(RAW_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function writeRaw(entries: string[]) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(RAW_KEY, JSON.stringify(entries.slice(-4)));
  } catch {
    /* ignore */
  }
}

/** Record a visit. Call this on every location change. */
export function recordVisit(pathname: string) {
  if (!isBrowser() || !pathname) return;

  const raw = readRaw();
  if (raw[raw.length - 1] !== pathname) {
    raw.push(pathname);
    writeRaw(raw);
  }

  // Auth screens (login, session expiry bounce, OAuth callback) are transient: never
  // record them as a back destination.
  if (isAuthPath(pathname)) return;

  const stack = readStack();
  if (stack[stack.length - 1] !== pathname) {
    stack.push(pathname);
    writeStack(stack);
  }
  const section = sectionOf(pathname);
  if (section) {
    try {
      window.localStorage.setItem(SECTION_KEY, section);
    } catch {
      /* ignore */
    }
  }
}

/**
 * True when the entry immediately before the current one was an auth screen — i.e. the
 * user arrived here through a login / session-expiry redirect. Browser history.back()
 * would drop them onto that screen (and usually bounce straight back), so callers should
 * use the persisted trail instead.
 */
export function cameFromAuthRedirect(currentPath: string): boolean {
  const raw = readRaw();
  let i = raw.length - 1;
  while (i >= 0 && raw[i] === currentPath) i -= 1;
  return i >= 0 ? isAuthPath(raw[i]) : false;
}

/** The section the user was last in, across tabs. */
export function getLastSection(): string | null {
  if (!isBrowser()) return null;
  try {
    return window.localStorage.getItem(SECTION_KEY);
  } catch {
    return null;
  }
}

/**
 * Best "back" destination when the router has no in-memory history
 * (fresh tab, hard refresh, or direct deep link), or when the previous entry was an
 * intermediate auth screen. Auth paths are always skipped.
 */
export function getPersistedBackTarget(currentPath: string, fallbackTo: string): string {
  const stack = readStack();
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i] && stack[i] !== currentPath && !isAuthPath(stack[i])) return stack[i];
  }
  const section = getLastSection();
  if (section && section !== currentPath && !isAuthPath(section)) return section;
  return isAuthPath(fallbackTo) ? "/" : fallbackTo;
}

/** Pop the current entry so repeated back presses keep walking backwards. */
export function popPersistedEntry(currentPath: string) {
  const stack = readStack();
  while (stack.length && stack[stack.length - 1] === currentPath) stack.pop();
  if (stack.length) stack.pop();
  writeStack(stack);
}

/** Human-readable label for a section path, e.g. "/admin" → "Admin". */
export function getSectionLabel(path: string): string {
  const section = sectionOf(path);
  if (!section) return "previous page";
  const map: Record<string, string> = {
    "/admin": "Admin",
    "/portal": "Portal",
    "/living": "Student Living",
    "/pay": "Grow-Link Pay",
    "/nexus": "Nexus",
    "/onboarding": "Onboarding",
    "/start": "Start hub",
  };
  return map[section] ?? section.replace(/^\//, "").replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Clear the persisted navigation trail for this browser: the path stack, saved scroll
 * offsets, any pending back-intent, and the "last section" pointer.
 * Used by the "Start fresh" control so Go Back stops offering old destinations.
 */
export function clearNavTrail() {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STACK_KEY);
    window.localStorage.removeItem(RAW_KEY);

    window.localStorage.removeItem(SCROLL_KEY);
    window.localStorage.removeItem(RESTORE_KEY);
    window.localStorage.removeItem(SECTION_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
  window.dispatchEvent(new Event(NAV_TRAIL_CLEARED));
}

/** Event fired after the trail is cleared so mounted controls can re-render. */
export const NAV_TRAIL_CLEARED = "gl.nav.cleared";

/** True when there is any persisted trail worth clearing. */
export function hasNavTrail(): boolean {
  if (!isBrowser()) return false;
  return readStack().length > 0 || getLastSection() != null;
}

/** Mount once (root) to keep the persisted trail up to date. */
export function useNavHistoryRecorder() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    recordVisit(pathname);
  }, [pathname]);
}

/* ------------------------------------------------------------------ *
 * Scroll position persistence
 *
 * TanStack's built-in scroll restoration only covers in-memory history.
 * We additionally persist scroll offsets per path in localStorage so a
 * "Go back" after a refresh (or after reopening the browser) lands the user exactly
 * where they left off.
 * ------------------------------------------------------------------ */

const SCROLL_KEY = "gl.nav.scroll";
const RESTORE_KEY = "gl.nav.restoreIntent";
const MAX_SCROLL_ENTRIES = 30;

type ScrollMap = Record<string, number>;

function readScrollMap(): ScrollMap {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(SCROLL_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as ScrollMap) : {};
  } catch {
    return {};
  }
}

function writeScrollMap(map: ScrollMap) {
  if (!isBrowser()) return;
  try {
    const entries = Object.entries(map).slice(-MAX_SCROLL_ENTRIES);
    window.localStorage.setItem(SCROLL_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* ignore */
  }
}

/** Remember the current scroll offset for a path. */
export function saveScrollPosition(pathname: string, y = isBrowser() ? window.scrollY : 0) {
  if (!isBrowser() || !pathname) return;
  const map = readScrollMap();
  // keep insertion order fresh so the trim above drops the oldest entries
  delete map[pathname];
  map[pathname] = Math.round(y);
  writeScrollMap(map);
}

export function getSavedScrollPosition(pathname: string): number | null {
  const map = readScrollMap();
  const y = map[pathname];
  return typeof y === "number" ? y : null;
}

/**
 * Flag that the next navigation is a history navigation (back OR forward), so the
 * recorder restores the saved scroll offset instead of starting at the top.
 * Pass "*" when the destination isn't known ahead of time (browser history back/forward).
 */
export function markRestoreNavigation(target = "*") {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(RESTORE_KEY, target);
  } catch {
    /* ignore */
  }
}

/** Back navigation: restore the destination's saved scroll offset. */
export const markBackNavigation = markRestoreNavigation;
/** Forward navigation: restore the destination's saved scroll offset. */
export const markForwardNavigation = markRestoreNavigation;

function consumeRestoreIntent(pathname: string): boolean {
  if (!isBrowser()) return false;
  try {
    const intent = window.localStorage.getItem(RESTORE_KEY);
    if (!intent) return false;
    window.localStorage.removeItem(RESTORE_KEY);
    return intent === "*" || intent === pathname;
  } catch {
    return false;
  }
}

/** How long we keep trying to reach the saved offset while async content streams in. */
const RESTORE_TIMEOUT_MS = 4000;

/**
 * Scroll to a saved offset, retrying while the page grows.
 *
 * Async routes (loaders, suspense queries, images) render short first, so a single
 * scrollTo lands at the wrong place — the document simply isn't tall enough yet. We
 * keep re-applying the offset until the page can actually reach it, the offset sticks
 * for a couple of frames, the user scrolls themselves, or we hit the timeout.
 */
function restoreScroll(pathname: string, onDone: () => void): () => void {
  const y = getSavedScrollPosition(pathname);
  if (y == null) {
    onDone();
    return () => {};
  }

  let cancelled = false;
  let raf = 0;
  let settled = 0;
  const deadline = Date.now() + RESTORE_TIMEOUT_MS;

  const finish = () => {
    if (cancelled) return;
    cancelled = true;
    if (raf) cancelAnimationFrame(raf);
    detach();
    onDone();
  };

  // Any deliberate user input wins over restoration.
  const onUserScroll = () => finish();
  const detach = () => {
    window.removeEventListener("wheel", onUserScroll);
    window.removeEventListener("touchstart", onUserScroll);
    window.removeEventListener("keydown", onUserScroll);
  };
  window.addEventListener("wheel", onUserScroll, { passive: true, once: true });
  window.addEventListener("touchstart", onUserScroll, { passive: true, once: true });
  window.addEventListener("keydown", onUserScroll, { once: true });

  const maxScroll = () =>
    Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0) -
    window.innerHeight;

  const step = () => {
    if (cancelled) return;
    raf = 0;

    if (window.scrollY !== y) window.scrollTo({ top: y, behavior: "auto" });

    const reachable = maxScroll() >= y - 2;
    const atTarget = Math.abs(window.scrollY - y) <= 2;

    // Only stop once the content is tall enough AND we've held the offset for a
    // few frames — otherwise late-loading content can still push us off target.
    if (reachable && atTarget) {
      settled += 1;
      if (settled >= 5) return finish();
    } else {
      settled = 0;
    }

    if (Date.now() > deadline) return finish();
    raf = requestAnimationFrame(step);
  };

  raf = requestAnimationFrame(step);
  return finish;
}

/**
 * Mount once (root): keeps scroll offsets persisted and restores them for both
 * back and forward history navigation, after the route's data has loaded.
 */
export function useScrollPersistence() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Route loaders / pending components must settle before we measure the page.
  const isLoading = useRouterState({ select: (s) => s.status !== "idle" || s.isLoading });

  // Restore intent is claimed as soon as the navigation happens, but acted on only
  // once loading finishes (which may be several renders later).
  const pendingRestore = useRef(false);
  const restoring = useRef(false);

  useEffect(() => {
    if (!isBrowser()) return;
    if (consumeRestoreIntent(pathname)) pendingRestore.current = true;
  }, [pathname]);

  useEffect(() => {
    if (!isBrowser()) return;
    if (isLoading || !pendingRestore.current) return;
    pendingRestore.current = false;
    restoring.current = true;
    const cancel = restoreScroll(pathname, () => {
      restoring.current = false;
    });
    return () => {
      cancel();
      restoring.current = false;
    };
  }, [pathname, isLoading]);

  useEffect(() => {
    if (!isBrowser()) return;

    let raf = 0;
    const onScroll = () => {
      // Don't overwrite the saved offset with the intermediate positions we
      // produce while restoring, or with the top-of-page value of a route
      // that is still loading its content.
      if (restoring.current || pendingRestore.current) return;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        saveScrollPosition(pathname);
      });
    };
    const onHide = () => saveScrollPosition(pathname);

    // popstate covers BOTH directions (browser/keyboard back and forward, and
    // router.history.back()/forward()). Persist where we are before leaving, then
    // ask the next render to restore the destination's offset.
    const onPopState = () => {
      if (!restoring.current) saveScrollPosition(pathname);
      markRestoreNavigation("*");
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
      if (!restoring.current) saveScrollPosition(pathname);
    };
  }, [pathname]);
}

/* ------------------------------------------------------------------ */
/* Debug snapshot                                                      */
/* ------------------------------------------------------------------ */

export type NavTrailSnapshot = {
  /** Back-eligible trail (auth screens excluded), oldest → newest. */
  stack: string[];
  /** Raw visit log including auth screens, oldest → newest. */
  raw: { path: string; isAuth: boolean }[];
  /** Last section remembered across tabs. */
  lastSection: string | null;
  lastSectionLabel: string | null;
  /** Saved scroll offsets per path, oldest → newest. */
  scroll: { path: string; y: number }[];
  /** Pending restore intent, if a back/forward restore is queued. */
  restoreIntent: string | null;
};

/** Read-only view of everything persisted for this browser — used by the debug panel. */
export function getNavTrailSnapshot(): NavTrailSnapshot {
  const lastSection = getLastSection();
  let restoreIntent: string | null = null;
  if (isBrowser()) {
    try {
      restoreIntent = window.localStorage.getItem(RESTORE_KEY);
    } catch {
      restoreIntent = null;
    }
  }
  return {
    stack: readStack(),
    raw: readRaw().map((path) => ({ path, isAuth: isAuthPath(path) })),
    lastSection,
    lastSectionLabel: lastSection ? getSectionLabel(lastSection) : null,
    scroll: Object.entries(readScrollMap()).map(([path, y]) => ({ path, y })),
    restoreIntent,
  };
}
