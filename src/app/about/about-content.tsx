import { GrowLinkMark } from "@/components/grow-link-mark";

export const ABOUT_TITLE = "About — Grow-Link";
export const ABOUT_DESCRIPTION =
  "Grow-Link is a student fintech platform connecting students to financial tools, trusted partners, services and opportunities.";
export const ABOUT_OG_TITLE = "About Grow-Link";
export const ABOUT_OG_DESCRIPTION =
  "One campus. Connected. A connected ecosystem where students can learn, grow and thrive.";

export function AboutContent({ logoSrc }: { logoSrc?: string }) {
  return (
    <div className="gl-editorial">
      <section className="gl-editorial-hero gl-editorial-hero-live">
        <div className="gl-editorial-hero-grid">
          <div className="gl-editorial-hero-copy">
            <GrowLinkMark size="lg" className="mb-6" src={logoSrc} />
            <p className="gl-editorial-kicker">[ ABOUT GROW-LINK ]</p>
            <h1>Ambition needs<br /><span>a connected path.</span></h1>
            <p className="gl-editorial-lede">Grow-Link connects financial tools, trusted partners, education and opportunity in one student-centred ecosystem.</p>
          </div>
          <div className="gl-editorial-hero-index"><span>PURPOSE</span><span>CONNECTION</span><span>INTEGRITY</span><span>INNOVATION</span></div>
        </div>
      </section>
      <section className="gl-editorial-section">
        <div className="gl-editorial-heading"><p>[ OUR SYSTEM ]</p><h2>One ecosystem.<br />Every student.</h2></div>
        <div className="gl-editorial-card-grid gl-editorial-card-grid-3">
          <article className="gl-editorial-feature"><div className="gl-editorial-feature-top"><span>VISION</span></div><h3>Potential realised</h3><p>Every student has the financial confidence, support and opportunities to realise their full potential.</p></article>
          <article className="gl-editorial-feature"><div className="gl-editorial-feature-top"><span>MISSION</span></div><h3>Connected success</h3><p>We connect students to innovative financial solutions, trusted partners and life-changing opportunities.</p></article>
          <article className="gl-editorial-feature"><div className="gl-editorial-feature-top"><span>VALUES</span></div><h3>Purpose in practice</h3><p>Purpose, connection, integrity, innovation, inclusion and measurable impact guide every decision.</p></article>
        </div>
      </section>
    </div>
  );
}
