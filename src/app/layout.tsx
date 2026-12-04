import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/styles/global.css";
import { ecosystemThemeCss } from "@/config/ecosystem";
import { SkipToContent } from "@/components/skip-to-content";
import { CookieConsentBanner } from "./cookie-consent-banner";
import { NavHistoryRecorder } from "./nav-history-recorder";

/*
 * Root layout for the Next.js app (replaces src/routes/__root.tsx page by page).
 *
 * Not moved yet, on purpose — each arrives with the slice that needs it:
 * - useIdleSignOut + Supabase auth listener → auth slice
 * - installStudentPrivacyFreeze → first slice that reads student data
 * - usage tracking, toasts, download status centre → first page that uses them
 */

const DESCRIPTION =
  "One platform to accredit residences, allocate rooms, disburse bursaries, and run property operations for South African student accommodation.";
const DEFAULT_TITLE = "Grow-Link — Student housing, bursaries & operations";

export const metadata: Metadata = {
  title: DEFAULT_TITLE,
  description: DESCRIPTION,
  authors: [{ name: "Grow-Link" }],
  applicationName: "Grow-Link",
  appleWebApp: { title: "Grow-Link" },
  icons: { icon: { url: "/favicon.png", type: "image/png" }, apple: "/favicon.png" },
  openGraph: { siteName: "Grow-Link", title: DEFAULT_TITLE, description: DESCRIPTION, type: "website" },
  twitter: { card: "summary_large_image", title: DEFAULT_TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
        <style dangerouslySetInnerHTML={{ __html: ecosystemThemeCss }} />
      </head>
      <body>
        <NavHistoryRecorder />
        <SkipToContent />
        {children}
        <CookieConsentBanner />
      </body>
    </html>
  );
}
