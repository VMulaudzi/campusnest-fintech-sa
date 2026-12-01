import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Cross-session signal for residence access changes (owner links / unlinks).
 *
 * Realtime `postgres_changes` can't help here: before a provider is linked the
 * residence row is invisible to them under RLS, so no change event is delivered.
 * A broadcast channel is not RLS-scoped, so the admin who performs the link can
 * tell the affected account(s) to refetch immediately.
 */
const CHANNEL = "access-changes";
const EVENT = "residence-access";

const channel = supabase.channel(CHANNEL, { config: { broadcast: { self: true } } });
let subscribed = false;

function ensureSubscribed() {
  if (!subscribed) {
    subscribed = true;
    channel.subscribe();
  }
  return channel;
}

/** Tell affected accounts (and this tab) that residence access changed. */
export function notifyAccessChanged(userIds: (string | null | undefined)[] = []) {
  const ids = userIds.filter((x): x is string => Boolean(x));
  void ensureSubscribed().send({
    type: "broadcast",
    event: EVENT,
    payload: { userIds: ids, at: Date.now() },
  });
}

/** Query keys that depend on which residences an account may operate. */
export function invalidateAccessQueries(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ["my-buildings"] });
  void qc.invalidateQueries({ queryKey: ["provider-dashboard"] });
  void qc.invalidateQueries({ queryKey: ["provider-access-helper"] });
  void qc.invalidateQueries({ queryKey: ["provider-links"] });
  void qc.invalidateQueries({ queryKey: ["building-access"] });
}

/**
 * Listen for access changes. Refetches when the broadcast targets this account
 * (or targets everyone), so a newly linked residence appears without a reload.
 */
export function useAccessChangeListener() {
  const qc = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    let uid: string | null = null;
    void supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) uid = data.user?.id ?? null;
    });

    const ch = ensureSubscribed();
    const handler = (msg: { payload?: { userIds?: string[] } }) => {
      const ids = msg?.payload?.userIds ?? [];
      if (ids.length === 0 || (uid && ids.includes(uid))) invalidateAccessQueries(qc);
    };
    ch.on("broadcast", { event: EVENT }, handler);

    return () => {
      cancelled = true;
    };
  }, [qc]);
}
