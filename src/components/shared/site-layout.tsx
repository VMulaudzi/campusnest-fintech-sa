import type { ReactNode } from "react";
import { BackButton } from "./back-button";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/**
 * Public marketing/legal page frame for Next.js pages
 * (port of src/components/site-layout.tsx).
 */
export function SiteLayout({ children, isHome = false }: { children: ReactNode; isHome?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <div className="mx-auto w-full max-w-6xl px-4 pt-4">
          <BackButton fallbackTo="/" hideWithoutHistory={isHome} />
        </div>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
