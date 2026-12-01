import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Menu, X } from "lucide-react";
import { BRAND_LOGO_URL } from "@/lib/brand";

const nav = [
  { to: "/", label: "Home" },
  { to: "/living", label: "Student Living" },
  { to: "/pay", label: "Grow-Link Pay" },
  { to: "/nexus", label: "Nexus" },
  { to: "/thrive", label: "Thrive" },
  { to: "/demo", label: "Watch demo" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
] as const;

export function SiteHeader() {
  const [authed, setAuthed] = useState(false);
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setAuthed(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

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

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur">
      <div className="mx-auto grid h-16 max-w-7xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 sm:h-24 sm:px-6 md:h-28 md:flex md:justify-between">
        <Link
          to="/"
          aria-label="Grow-Link home"
          className="flex shrink-0 items-center gap-2 rounded-lg bg-background p-1 shadow-sm ring-1 ring-border/60 transition hover:shadow-md sm:p-1.5"
        >
          <img
            src={BRAND_LOGO_URL}
            alt="Grow-Link"
            className="h-11 w-auto shrink-0 object-contain sm:h-20 md:h-24"
          />
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "text-foreground font-medium" }}
              activeOptions={{ exact: n.to === "/" }}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {authed ? (
            <Button asChild size="sm">
              <Link to="/admin/dashboard">Dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link to="/auth">Sign in</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/auth" search={{ mode: "signup" as const }}>
                  Sign up
                </Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center justify-self-end gap-1 md:hidden">
        <Button asChild size="sm">
          {authed ? (
            <Link to="/admin/dashboard">Dashboard</Link>
          ) : (
            <Link to="/auth">Sign in</Link>
          )}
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
                key={n.to}
                to={n.to}
                className="flex min-h-11 items-center rounded px-2 py-2 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => closeMenu()}
              >
                {n.label}
              </Link>
            ))}
            {authed ? (
              <Link
                to="/admin/dashboard"
                onClick={() => closeMenu()}
                className="flex min-h-11 items-center justify-center rounded bg-primary px-3 py-2 text-center text-sm text-primary-foreground"
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/auth"
                  onClick={() => closeMenu()}
                  className="flex min-h-11 items-center justify-center rounded border border-border px-3 py-2 text-center text-sm"
                >
                  Sign in
                </Link>
                <Link
                  to="/auth"
                  search={{ mode: "signup" as const }}
                  onClick={() => closeMenu()}
                  className="flex min-h-11 items-center justify-center rounded bg-primary px-3 py-2 text-center text-sm text-primary-foreground"
                >
                  Sign up
                </Link>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
