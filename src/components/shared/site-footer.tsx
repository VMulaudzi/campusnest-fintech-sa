"use client";

import Link from "next/link";
import { BRAND_LOGO_PATH } from "@/lib/brand";
import { resetConsent } from "@/lib/cookie-consent";

/** Public site footer (Next.js version of src/components/site-footer.tsx). */
export function SiteFooter() {
  return (
    <footer className="border-t border-border/60 bg-secondary/60">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div>
          <div className="flex items-center gap-2">
            <img src={BRAND_LOGO_PATH} alt="Grow-Link" className="h-8 w-auto object-contain" />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            At Grow-Link, every connection creates opportunity. Connect. Grow. Achieve.
          </p>
        </div>
        <div>
          <p className="text-sm font-semibold">Platform</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li><Link href="/solutions" className="hover:text-foreground">Solutions</Link></li>
            <li><Link href="/funders" className="hover:text-foreground">For funders</Link></li>
            <li><Link href="/living/partners" className="hover:text-foreground">For universities</Link></li>
            <li><Link href="/providers/register" className="hover:text-foreground">For service providers</Link></li>
            <li><Link href="/about" className="hover:text-foreground">About us</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold">Get started</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li><Link href="/demo" className="hover:text-foreground">Watch the demo</Link></li>
            <li><Link href="/contact" className="hover:text-foreground">Request a demo</Link></li>
            <li><Link href="/auth" className="hover:text-foreground">Admin sign in</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold">Contact</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li>hello@grow-link.co.za</li>
            <li>Johannesburg, South Africa</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} Grow-Link. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={resetConsent} className="underline underline-offset-2 hover:text-foreground">
              Cookie settings
            </button>
            <Link href="/terms-of-use" className="underline underline-offset-2 hover:text-foreground">
              Terms of use
            </Link>
            <Link href="/privacy-policy" className="underline underline-offset-2 hover:text-foreground">
              Privacy policy
            </Link>
            <p>Aligned with the Accommodation Accreditation Framework.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
