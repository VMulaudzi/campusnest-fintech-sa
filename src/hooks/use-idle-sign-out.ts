import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const DEFAULT_IDLE_MS = 5 * 60 * 1000; // 5 minutes
const WARN_MS = 60 * 1000; // warn 1 minute before
const TAB_MARKER = "gl-tab-open";
const HEARTBEAT_KEY = "gl-heartbeat";
const HEARTBEAT_MS = 3000; // how often each open tab stamps its heartbeat
const HEARTBEAT_STALE_MS = 10000; // older than this means no other tab is alive

/**
 * Session security:
 * - Signs the user out after 5 minutes of inactivity so an unattended device
 *   can't be used to reach student, financial or allocation data.
 * - Signs the user out when the app is closed (tab or browser). A marker in
 *   sessionStorage lives only as long as the tab; if a session exists on
 *   startup without the marker, the app was closed and reopened, so the
 *   stored session is cleared and the user must sign in again.
 * - Opening the app in a second tab while the browser is still open keeps the
 *   session (a shared heartbeat in localStorage proves another tab is alive).
 */
export function useIdleSignOut(idleMs: number = DEFAULT_IDLE_MS) {
  const timers = useRef<{ warn?: ReturnType<typeof setTimeout>; out?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    let active = true;

    const clear = () => {
      if (timers.current.warn) clearTimeout(timers.current.warn);
      if (timers.current.out) clearTimeout(timers.current.out);
    };

    // Every open tab stamps a shared heartbeat in localStorage. A freshly
    // opened tab checks it BEFORE stamping its own: if another tab beat
    // recently, the browser was already open and this is just a second tab —
    // the session must be kept. A stale heartbeat means every tab was closed,
    // so the surviving session is cleared.
    let lastBeat = 0;
    try {
      lastBeat = Number(localStorage.getItem(HEARTBEAT_KEY) ?? 0);
    } catch {
      lastBeat = 0;
    }
    const beat = () => {
      try {
        localStorage.setItem(HEARTBEAT_KEY, String(Date.now()));
      } catch {
        /* storage unavailable — fall back to tab-marker behaviour */
      }
    };
    beat();
    const heartbeat = setInterval(beat, HEARTBEAT_MS);

    const schedule = () => {
      clear();
      timers.current.warn = setTimeout(() => {
        toast.warning("You'll be signed out shortly", {
          description: "Move the mouse or press a key to stay signed in.",
        });
      }, Math.max(0, idleMs - WARN_MS));
      timers.current.out = setTimeout(async () => {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return;
        await supabase.auth.signOut();
        toast.info("Signed out after 5 minutes of inactivity.");
        window.location.assign("/auth");
      }, idleMs);
    };

    const start = async () => {
      // App was closed and reopened: sessionStorage is empty in a fresh tab,
      // so any surviving session must be cleared back to the sign-in page.
      // Exception: links from emails (password reset, confirmation, magic link)
      // and sign-in returns open a fresh tab carrying a brand-new session —
      // that is a deliberate sign-in, not a reopened app.
      const { hash, search, pathname } = window.location;
      const freshAuthLink =
        pathname === "/reset-password" ||
        /access_token=|type=(recovery|signup|magiclink|invite|email)/.test(hash) ||
        /[?&](code|token_hash)=/.test(search);
      const otherTabAlive = Date.now() - lastBeat < HEARTBEAT_STALE_MS;
      const wasOpen =
        sessionStorage.getItem(TAB_MARKER) === "1" || freshAuthLink || otherTabAlive;
      sessionStorage.setItem(TAB_MARKER, "1");
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session && !wasOpen) {
        await supabase.auth.signOut();
        clear();
        window.location.assign("/auth");
        return;
      }
      if (data.session) schedule();
      else clear();
    };

    void start();

    const events = ["mousemove", "keydown", "click", "scroll", "touchstart", "visibilitychange"] as const;
    const onActivity = () => {
      if (timers.current.out) schedule();
    };
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") clear();
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") schedule();
    });

    return () => {
      active = false;
      clear();
      clearInterval(heartbeat);
      events.forEach((e) => window.removeEventListener(e, onActivity));
      sub.subscription.unsubscribe();
    };
  }, [idleMs]);
}
