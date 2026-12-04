"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  getPersistedBackTarget,
  getSectionLabel,
  markBackNavigation,
  NAV_TRAIL_CLEARED,
  popPersistedEntry,
  saveScrollPosition,
} from "@/lib/nav-history";

/**
 * "Go back" control for Next.js pages (port of src/components/back-button.tsx).
 *
 * Difference from the TanStack version: Next.js does not say whether there is
 * in-app history, so this always walks the persisted Grow-Link trail
 * (src/lib/nav-history.ts) instead of calling browser history.back(). That is
 * the same path the TanStack button takes on a fresh tab or deep link, and it
 * can never send the user off-site or back onto a sign-in screen.
 */
export function BackButton({
  fallbackTo = "/",
  label = "Go back",
  className,
  hideWithoutHistory,
}: {
  fallbackTo?: string;
  label?: string;
  className?: string;
  hideWithoutHistory?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  // localStorage is only readable after hydration.
  const [hydrated, setHydrated] = useState(false);
  const [, setTrailVersion] = useState(0);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    const bump = () => setTrailVersion((v) => v + 1);
    window.addEventListener(NAV_TRAIL_CLEARED, bump);
    return () => window.removeEventListener(NAV_TRAIL_CLEARED, bump);
  }, []);

  if (!hydrated) return null;
  const target = getPersistedBackTarget(pathname, fallbackTo);
  if (hideWithoutHistory && target === pathname) return null;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn("-ml-2 gap-1 text-muted-foreground hover:text-foreground", className)}
            onClick={() => {
              saveScrollPosition(pathname);
              markBackNavigation(target);
              popPersistedEntry(pathname);
              router.push(target);
            }}
          >
            <ArrowLeft className="h-4 w-4" />
            {label}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start">
          <p>Back to {getSectionLabel(target)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
