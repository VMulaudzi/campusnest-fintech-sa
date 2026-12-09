import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles/global.css?url";
import { ecosystemThemeCss } from "@/config/ecosystem";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { BackButton } from "@/components/back-button";
import { useNavHistoryRecorder, useScrollPersistence } from "@/lib/nav-history";
import { useUsageTracker } from "@/lib/usage-tracking";
import { useIdleSignOut } from "@/hooks/use-idle-sign-out";
import { SiteHeader } from "@/components/site-header";
import { CookieConsentBanner } from "@/components/cookie-consent-banner";
import { SkipToContent } from "@/components/skip-to-content";
import { DownloadStatusCenter } from "@/components/download-status-center";
import { installStudentPrivacyFreeze } from "@/lib/student-privacy-freeze";

installStudentPrivacyFreeze();

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="font-serif text-7xl font-semibold text-primary">404</p>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <BackButton fallbackTo="/" className="ml-0" />
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. Try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <BackButton fallbackTo="/" className="ml-0" />
          <button
            onClick={() => { router.invalidate(); reset(); }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground hover:text-accent-foreground"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Grow-Link — Student housing, bursaries & operations" },
      {
        name: "description",
        content:
          "One platform to accredit residences, allocate rooms, disburse bursaries, and run property operations for South African student accommodation.",
      },
      { name: "author", content: "Grow-Link" },
      { property: "og:site_name", content: "Grow-Link" },
      { name: "apple-mobile-web-app-title", content: "Grow-Link" },
      { name: "application-name", content: "Grow-Link" },
      { property: "og:title", content: "Grow-Link — Student housing, bursaries & operations" },
      {
        property: "og:description",
        content:
          "One platform to accredit residences, allocate rooms, disburse bursaries, and run property operations for South African student accommodation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Grow-Link — Student housing, bursaries & operations" },
      { name: "twitter:description", content: "One platform to accredit residences, allocate rooms, disburse bursaries, and run property operations for South African student accommodation." },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "apple-touch-icon", href: "/favicon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@300;400;500;600;700&family=Caveat:wght@600&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <style dangerouslySetInnerHTML={{ __html: ecosystemThemeCss }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useNavHistoryRecorder();
  useScrollPersistence();
  useUsageTracker();
  useIdleSignOut();


  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  const privatePrefixes = [
    "/admin",
    "/portal",
    "/staff",
    "/campus-repairs",
    "/partner-portal",
    "/providers/portal",
  ];
  const standAlonePublicRoutes = [
    "/",
    "/commercial-presentation",
    "/.lovable/oauth/consent",
  ];
  const standAlonePublicPrefixes = [
    "/complete/",
    "/download",
    "/pay/confirm/",
  ];
  const usePublicNavbar =
    !privatePrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)) &&
    !standAlonePublicRoutes.includes(pathname) &&
    !standAlonePublicPrefixes.some((prefix) => pathname.startsWith(prefix));

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={0}>
        <SkipToContent />
        {usePublicNavbar ? <SiteHeader /> : null}
        <Outlet />
        <Toaster richColors position="top-right" />
        <CookieConsentBanner />
        <DownloadStatusCenter />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
