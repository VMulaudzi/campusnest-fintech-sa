"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getConsent, setConsent, subscribeConsent, type ConsentValue } from "@/lib/cookie-consent";

/**
 * Bottom sheet asking for analytics consent; renders only when no choice was made.
 * Next.js version of src/components/cookie-consent-banner.tsx (same storage key,
 * so a choice made in either app is respected by the other).
 */
export function CookieConsentBanner() {
  const [consent, setLocal] = useState<ConsentValue | null | undefined>(undefined);

  useEffect(() => {
    setLocal(getConsent());
    return subscribeConsent(setLocal);
  }, []);

  // undefined = not hydrated yet; avoids a server/client mismatch.
  if (consent !== null) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 p-4 shadow-lg backdrop-blur"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            We use privacy-safe analytics cookies to understand how Grow-Link is used. Nothing is
            tracked until you agree.{" "}
            <Link href="/about" className="underline underline-offset-2 hover:text-foreground">
              Learn more
            </Link>
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" onClick={() => setConsent("declined")}>
            Decline
          </Button>
          <Button size="sm" onClick={() => setConsent("accepted")}>
            Accept analytics
          </Button>
        </div>
      </div>
    </div>
  );
}
