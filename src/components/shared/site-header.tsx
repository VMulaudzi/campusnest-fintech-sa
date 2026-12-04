"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BRAND_LOGO_PATH } from "@/lib/brand";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/", label: "Home" },
  { href: "/living", label: "Student Living" },
  { href: "/pay", label: "Grow-Link Pay" },
  { href: "/nexus", label: "Nexus" },
  { href: "/thrive", label: "Thrive" },
  { href: "/demo", label: "Watch demo" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
] as const;

/**
 * Public site header (Next.js version of src/components/site-header.tsx).
 *
 * Migration note: the TanStack header swaps "Sign in" for "Dashboard" when a
 * Supabase session exists. Sign-in has not moved to Next.js yet, so this
 * header always shows the signed-out links until the auth slice lands.
 */
export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Close the mobile menu whenever the route changes (e.g. browser back/forward).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Move focus into the panel when it opens so keyboard users land on the first link.
  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [open]);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) toggleRef.current?.focus();
  };

  // Escape closes the menu and returns focus to the toggle; Tab past the last
  // item closes it too, so focus continues into the page in document order.
  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key !== "Tab" || event.shiftKey) return;
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("a, button") ?? []);
    if (items.length > 0 && document.activeElement === items[items.length - 1]) setOpen(false);
  };

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur">
      <div className="mx-auto grid h-16 max-w-7xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 sm:h-24 sm:px-6 md:h-28 md:flex md:justify-between">
        <Link
          href="/"
          aria-label="Grow-Link home"
          className="flex shrink-0 items-center gap-2 rounded-lg bg-background p-1 shadow-sm ring-1 ring-border/60 transition hover:shadow-md sm:p-1.5"
        >
          <img
            src={BRAND_LOGO_PATH}
            alt="Grow-Link"
            className="h-11 w-auto shrink-0 object-contain sm:h-20 md:h-24"
          />
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className={cn(
                "text-sm text-muted-foreground transition-colors hover:text-foreground",
                isActive(n.href) && "text-foreground font-medium",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/auth">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/auth?mode=signup">Sign up</Link>
          </Button>
        </div>

        <div className="flex items-center justify-self-end gap-1 md:hidden">
          <Button asChild size="sm">
            <Link href="/auth">Sign in</Link>
          </Button>
          <button
            ref={toggleRef}
            type="button"
            className="-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close main menu" : "Open main menu"}
            aria-expanded={open}
            aria-controls="mobile-menu-panel"
          >
            {open ? (
              <X className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Menu className="h-6 w-6" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {open && (
        <div
          id="mobile-menu-panel"
          ref={panelRef}
          onKeyDown={onPanelKeyDown}
          className="border-t border-border/60 bg-background md:hidden"
        >
          <nav aria-label="Mobile menu" className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-3">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className="flex min-h-11 items-center rounded px-2 py-2 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => closeMenu()}
              >
                {n.label}
              </Link>
            ))}
            <Link
              href="/auth"
              onClick={() => closeMenu()}
              className="flex min-h-11 items-center justify-center rounded border border-border px-3 py-2 text-center text-sm"
            >
              Sign in
            </Link>
            <Link
              href="/auth?mode=signup"
              onClick={() => closeMenu()}
              className="flex min-h-11 items-center justify-center rounded bg-primary px-3 py-2 text-center text-sm text-primary-foreground"
            >
              Sign up
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
