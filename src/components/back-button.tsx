import { useCanGoBack, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  cameFromAuthRedirect,
  getPersistedBackTarget,
  getSectionLabel,
  markBackNavigation,
  NAV_TRAIL_CLEARED,
  popPersistedEntry,
  saveScrollPosition,
} from "@/lib/nav-history";

/**
 * Universal "Go back" control.
 * Uses browser/router history when available, otherwise falls back to the persisted
 * navigation trail (survives refresh and new tabs), and finally to a sensible route.
 */
export function BackButton({
  fallbackTo = "/",
  label = "Go back",
  className,
  hideWithoutHistory,
  showTooltip = true,
}: {
  fallbackTo?: string;
  label?: string;
  className?: string;
  /** On pages like the home page, only show the control when there is somewhere to go back to. */
  hideWithoutHistory?: boolean;
  showTooltip?: boolean;
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Re-read the persisted trail when it is cleared via the "Start fresh" control.
  const [trailVersion, setTrailVersion] = useState(0);
  // localStorage is only readable after hydration; reading it during render would make the
  // server and client markup differ.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    const bump = () => setTrailVersion((v) => v + 1);
    window.addEventListener(NAV_TRAIL_CLEARED, bump);
    return () => window.removeEventListener(NAV_TRAIL_CLEARED, bump);
  }, []);
  void trailVersion;

  const persisted = hydrated ? getPersistedBackTarget(pathname, fallbackTo) : fallbackTo;
  // If we landed here via a login / session-expiry redirect, browser history.back()
  // would drop the user on the auth screen (which usually bounces them right back).
  const viaAuth = hydrated ? cameFromAuthRedirect(pathname) : false;
  const useHistory = canGoBack && !viaAuth;
  const hasSomewhereToGo = useHistory || persisted !== pathname;

  // The tooltip describes the section we will return to. We use the persisted target as
  // the best stable guess, because browser history back() doesn't expose the previous URL
  // to us in a reliable way.
  const targetLabel = getSectionLabel(persisted);
  const tooltipText = `Back to ${targetLabel}`;

  if (!hydrated) return null;
  if (hideWithoutHistory && !hasSomewhereToGo) return null;

  const button = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("-ml-2 gap-1 text-muted-foreground hover:text-foreground", className)}
      onClick={() => {
        saveScrollPosition(pathname);
        if (useHistory) {
          markBackNavigation("*");
          router.history.back();
          return;
        }
        const target = getPersistedBackTarget(pathname, fallbackTo);
        markBackNavigation(target);
        popPersistedEntry(pathname);
        navigate({ to: target });
      }}
    >

      <ArrowLeft className="h-4 w-4" />
      {label}
    </Button>
  );

  if (!showTooltip) return button;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="bottom" align="start">
          <p>{tooltipText}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
