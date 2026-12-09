import { Link } from "@tanstack/react-router";
import { BRAND_LOGO_URL } from "@/lib/brand";
import { resetConsent } from "@/lib/cookie-consent";

export function SiteFooter() {
  return (
    <footer className="gl-public-footer">
      <div className="mx-auto grid max-w-[1520px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_.7fr_.7fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <img src={BRAND_LOGO_URL} alt="Grow-Link" className="h-9 w-9 object-contain brightness-0 invert" />
            <span className="gl-nav-wordmark text-white">Grow-Link</span>
          </div>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/65">
            Live well, fund your studies, get supported and start your career — one calm, connected ecosystem built around you.
          </p>
        </div>
        <div>
          <p className="gl-footer-heading">Ecosystem</p>
          <ul className="gl-footer-links mt-5">
            <li><Link to="/living">Student Living</Link></li>
            <li><Link to="/pay">Grow-Link Pay</Link></li>
            <li><Link to="/nexus">Nexus Network</Link></li>
            <li><Link to="/thrive">Success Thrive</Link></li>
          </ul>
        </div>
        <div>
          <p className="gl-footer-heading">Company</p>
          <ul className="gl-footer-links mt-5">
            <li><Link to="/about">About us</Link></li>
            <li><Link to="/solutions">Solutions</Link></li>
            <li><Link to="/funders">For funders</Link></li>
            <li><Link to="/providers/register">For providers</Link></li>
          </ul>
        </div>
        <div>
          <p className="gl-footer-heading">Get started</p>
          <ul className="gl-footer-links mt-5">
            <li><Link to="/demo">Watch the films</Link></li>
            <li><Link to="/contact">Request a demo</Link></li>
            <li><Link to="/auth" search={{ mode: "signup" as const }}>Join the ecosystem</Link></li>
            <li><button type="button" onClick={resetConsent}>Cookie settings</button></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/15">
        <div className="gl-footer-bottom mx-auto flex max-w-[1520px] flex-col items-start justify-between gap-3 px-4 py-5 sm:px-6 md:flex-row md:items-center">
          <p>© {new Date().getFullYear()} Grow-Link / NextGen Dept</p>
          <div className="flex flex-wrap gap-4">
            <Link to="/terms-of-use">Terms of use</Link>
            <Link to="/privacy-policy">Privacy policy</Link>
          </div>
          <p>Johannesburg, South Africa</p>
        </div>
      </div>
    </footer>
  );
}
