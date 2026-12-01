import { useCallback, useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bug, RefreshCw, ChevronDown, ChevronRight } from "lucide-react";
import { getNavTrailSnapshot, NAV_TRAIL_CLEARED, type NavTrailSnapshot } from "@/lib/nav-history";

const EMPTY: NavTrailSnapshot = {
  stack: [],
  raw: [],
  lastSection: null,
  lastSectionLabel: null,
  scroll: [],
  restoreIntent: null,
};

/**
 * Small in-app debug view of the persisted navigation trail and scroll offsets
 * for this browser. Read-only — nothing here mutates the trail.
 */
export function NavTrailDebug() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<NavTrailSnapshot>(EMPTY);

  const refresh = useCallback(() => setSnap(getNavTrailSnapshot()), []);

  useEffect(() => {
    refresh();
    const onCleared = () => refresh();
    window.addEventListener(NAV_TRAIL_CLEARED, onCleared);
    return () => window.removeEventListener(NAV_TRAIL_CLEARED, onCleared);
  }, [refresh, pathname, open]);

  return (
    <div className="rounded-lg border border-border bg-muted/20">
      <div className="flex items-center justify-between gap-2 p-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-sm font-medium"
          aria-expanded={open}
        >
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <Bug className="h-4 w-4 text-muted-foreground" />
          Debug: saved trail &amp; scroll offsets
        </button>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{snap.stack.length} steps</Badge>
          <Button variant="ghost" size="icon" onClick={refresh} aria-label="Refresh debug snapshot">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {open ? (
        <div className="space-y-4 border-t border-border p-3 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Current path" value={pathname} />
            <Field label="Last section" value={snap.lastSectionLabel ? `${snap.lastSectionLabel} (${snap.lastSection})` : "—"} />
            <Field label="Pending restore intent" value={snap.restoreIntent ?? "none"} />
            <Field label="Saved scroll entries" value={String(snap.scroll.length)} />
          </div>

          <Section title="Back trail (auth screens skipped)">
            {snap.stack.length === 0 ? (
              <Empty>No persisted trail saved.</Empty>
            ) : (
              <ol className="space-y-1">
                {snap.stack.map((p, i) => (
                  <li key={`${p}-${i}`} className="flex items-center justify-between gap-2 font-mono">
                    <span className="truncate">
                      <span className="text-muted-foreground">{i + 1}.</span> {p}
                    </span>
                    {p === pathname ? <Badge variant="outline">current</Badge> : null}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="Raw visit log">
            {snap.raw.length === 0 ? (
              <Empty>Nothing recorded yet.</Empty>
            ) : (
              <ol className="space-y-1">
                {snap.raw.map((r, i) => (
                  <li key={`${r.path}-${i}`} className="flex items-center justify-between gap-2 font-mono">
                    <span className="truncate">
                      <span className="text-muted-foreground">{i + 1}.</span> {r.path}
                    </span>
                    {r.isAuth ? <Badge variant="destructive">auth — skipped</Badge> : null}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="Scroll offsets">
            {snap.scroll.length === 0 ? (
              <Empty>No scroll positions saved.</Empty>
            ) : (
              <ul className="space-y-1">
                {snap.scroll.map((s) => (
                  <li key={s.path} className="flex items-center justify-between gap-2 font-mono">
                    <span className="truncate">{s.path}</span>
                    <span className="text-muted-foreground">{s.y}px</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-background p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate font-mono">{value}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="rounded-md border border-border bg-background p-2">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}
