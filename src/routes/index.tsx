import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { CaptionedVideo } from "@/components/captioned-video";
import { DEMO_VIDEOS } from "@/lib/demo-videos";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Grow-Link — NextGen's Connected Growth Ecosystem" },
      {
        name: "description",
        content:
          "Live well, fund your studies, get supported and start your career — all in one calm, connected place built around you.",
      },
      { property: "og:title", content: "Grow-Link — One campus. Connected." },
      {
        property: "og:description",
        content:
          "Grow-Link unites accommodation, payments, career opportunities and student support in one connected ecosystem.",
      },
    ],
  }),
  component: Index,
});

const services = [
  {
    code: "GL_01",
    title: ["Student", "Living"],
    message: "A place to live. A place to succeed.",
    image:
      "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?q=80&w=1200&auto=format&fit=crop",
    alt: "Modern student living space",
    to: "/living" as const,
  },
  {
    code: "GL_02",
    title: ["Grow-Link", "Pay"],
    message: "Making education more accessible.",
    image:
      "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=1200&auto=format&fit=crop",
    alt: "Digital contactless payment",
    to: "/pay" as const,
  },
  {
    code: "GL_03",
    title: ["Nexus", "Network"],
    message: "Where your future begins.",
    image:
      "https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=1200&auto=format&fit=crop",
    alt: "Students connecting on campus",
    to: "/nexus" as const,
  },
  {
    code: "GL_04",
    title: ["Success", "Thrive"],
    message: "Supporting your success every day.",
    image:
      "https://images.unsplash.com/photo-1531482615713-2afd69097998?q=80&w=1200&auto=format&fit=crop",
    alt: "Graduate thriving at work",
    to: "/thrive" as const,
  },
];

const navItems = [
  { label: "Student Living", to: "/living" as const },
  { label: "Pay", to: "/pay" as const },
  { label: "Nexus", to: "/nexus" as const },
  { label: "Thrive", to: "/thrive" as const },
];

function BrandMark({ footer = false }: { footer?: boolean }) {
  return (
    <span className="gl-brand-mark" style={{ color: footer ? "#FFFFFF" : "#0A1128" }}>
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M4 23C5 14 11 12 14 12s9-3 9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="4.5" cy="23.5" r="3.5" fill="currentColor" />
        <circle cx="23.5" cy="4.5" r="3.5" fill="#BFFF00" stroke={footer ? "#FFFFFF" : "#0A1128"} strokeWidth="1.5" />
      </svg>
      <span className="gl-wordmark">Grow-Link</span>
    </span>
  );
}

function Index() {
  const [clock, setClock] = useState("00:00:00");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const updateClock = () => setClock(new Date().toTimeString().split(" ")[0]);
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      <style>{`
        :root {
          --gl-bg: #FFFFFF;
          --gl-navy: #0A1128;
          --gl-neon: #BFFF00;
          --gl-grid: 24px;
          --gl-border: rgba(10, 17, 40, 0.15);
        }
        .gl-page {
          min-height: 100vh;
          overflow-x: hidden;
          background-color: var(--gl-bg);
          color: var(--gl-navy);
          font-family: "Inter", "Plus Jakarta Sans", sans-serif;
        }
        .gl-grid {
          position: fixed;
          inset: 0;
          z-index: -1;
          pointer-events: none;
          background-image:
            linear-gradient(to right, var(--gl-border) 1px, transparent 1px),
            linear-gradient(to bottom, var(--gl-border) 1px, transparent 1px);
          background-size: calc(var(--gl-grid) * 4) calc(var(--gl-grid) * 4);
          opacity: .3;
        }
        .gl-nav {
          position: relative;
          z-index: 20;
          width: calc(100% - 48px);
          max-width: 1520px;
          height: 68px;
          margin: 24px auto 0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          padding: 10px 36px;
          background: rgba(255,255,255,.45);
          backdrop-filter: blur(40px);
          border: 1px solid rgba(255,255,255,.65);
          border-radius: 100px;
          box-shadow: 0 24px 48px rgba(10,17,40,.08);
        }
        .gl-brand-mark { display: inline-flex; align-items: center; gap: 10px; }
        .gl-wordmark {
          font-family: "Space Grotesk", "Plus Jakarta Sans", sans-serif;
          font-size: 1.25rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: -.02em;
        }
        .gl-nav-links { display: flex; gap: 36px; }
        .gl-nav-link {
          color: var(--gl-navy);
          text-decoration: none;
          font-family: "JetBrains Mono", monospace;
          font-size: 11px;
          letter-spacing: 2px;
          text-transform: uppercase;
          opacity: .65;
        }
        .gl-nav-link:hover { opacity: 1; border-bottom: 2px solid var(--gl-neon); }
        .gl-nav-right { display: flex; align-items: center; gap: 24px; }
        .gl-clock {
          font-family: "JetBrains Mono", monospace;
          font-size: 10px;
          letter-spacing: 2px;
          text-transform: uppercase;
          opacity: .6;
        }
        .gl-nav-cta {
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          border-radius: 100px;
          background: var(--gl-navy);
          color: #fff;
          padding: 12px 24px;
          font-family: "Space Grotesk", sans-serif;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1px;
          text-decoration: none;
          text-transform: uppercase;
        }
        .gl-nav-cta:hover { background: var(--gl-neon); color: var(--gl-navy); }
        .gl-menu-button { display: none; border: 0; background: transparent; color: var(--gl-navy); }
        .gl-main {
          max-width: 1600px;
          min-height: 100vh;
          margin: 0 auto;
          padding: 96px 96px 96px;
        }
        .gl-hero {
          min-height: calc(100vh - 176px);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding-top: 48px;
        }
        .gl-hero h1 {
          position: relative;
          z-index: 10;
          margin: 0 0 24px;
          font-family: "Space Grotesk", "Plus Jakarta Sans", sans-serif;
          font-size: clamp(4rem, 10vw, 8rem);
          font-weight: 900;
          line-height: .85;
          letter-spacing: -.04em;
          text-transform: uppercase;
        }
        .gl-hero-glass {
          width: 50%;
          margin: -40px 0 0 auto;
          padding: 48px;
          position: relative;
          z-index: 20;
          border: 1px solid rgba(255,255,255,.5);
          border-radius: 40px;
          background: rgba(255,255,255,.45);
          backdrop-filter: blur(40px);
          box-shadow: 0 20px 40px rgba(0,0,0,.05);
        }
        .gl-hero-glass p {
          max-width: 400px;
          margin: 0;
          font-size: 1.2rem;
          line-height: 1.5;
          font-weight: 500;
        }
        .gl-status {
          margin-top: 40px;
          font-family: "JetBrains Mono", monospace;
          font-size: 11px;
          line-height: 1.8;
        }
        .gl-services {
          display: grid;
          grid-template-columns: repeat(2, minmax(0,1fr));
          gap: 24px;
        }
        .gl-service {
          min-height: 580px;
          position: relative;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 36px;
          background: var(--gl-navy);
          color: #fff;
          text-decoration: none;
        }
        .gl-service:nth-child(even) { transform: translateY(72px); }
        .gl-card-bg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          transition: transform .6s cubic-bezier(.23,1,.32,1);
        }
        .gl-card-scrim {
          position: absolute;
          inset: 0;
          z-index: 1;
          background: linear-gradient(180deg, rgba(10,17,40,.1), rgba(10,17,40,.85));
        }
        .gl-card-number {
          position: relative;
          z-index: 2;
          width: fit-content;
          padding-bottom: 4px;
          border-bottom: 2px solid currentColor;
          font-family: "JetBrains Mono", monospace;
          font-size: 14px;
        }
        .gl-card-title {
          position: relative;
          z-index: 2;
          font-family: "Space Grotesk", sans-serif;
          font-size: clamp(2.25rem, 4vw, 3.5rem);
          font-weight: 700;
          line-height: .95;
          text-transform: uppercase;
        }
        .gl-card-footer {
          position: relative;
          z-index: 2;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          opacity: 0;
          transform: translateY(16px);
          transition: .35s ease;
        }
        .gl-service:hover .gl-card-bg { transform: scale(1.06); }
        .gl-service:hover .gl-card-footer { opacity: 1; transform: translateY(0); }
        .gl-card-message {
          max-width: 220px;
          font-size: .9rem;
          font-weight: 700;
          text-transform: uppercase;
        }
        .gl-card-action {
          width: 60px;
          height: 60px;
          flex: 0 0 60px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--gl-neon);
          color: #000;
          transition: .3s ease;
        }
        .gl-service:hover .gl-card-action { transform: scale(1.1) rotate(45deg); }
        .gl-about {
          margin-top: 144px;
          padding: 96px 0;
          border-top: 2px solid var(--gl-navy);
          display: flex;
          gap: 96px;
          align-items: center;
        }
        .gl-about-copy, .gl-about-media { flex: 1; min-width: 0; }
        .gl-about-copy { display: flex; flex-direction: column; gap: 24px; }
        .gl-eyebrow, .gl-about-meta, .gl-video-caption {
          font-family: "JetBrains Mono", monospace;
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 2px;
          opacity: .65;
        }
        .gl-about-title {
          margin: 0;
          font-family: "Space Grotesk", sans-serif;
          font-size: clamp(3rem, 5vw, 4.5rem);
          line-height: .95;
          font-weight: 900;
          letter-spacing: -.02em;
          text-transform: uppercase;
        }
        .gl-about-desc { max-width: 520px; margin: 0; font-size: 1.1rem; line-height: 1.6; font-weight: 500; }
        .gl-about-meta { line-height: 1.8; }
        .gl-about-media { display: flex; flex-direction: column; gap: 12px; }
        .gl-about-video { width: 100%; aspect-ratio: 16/9; object-fit: cover; border: 2px solid var(--gl-navy); background: var(--gl-navy); }
        .gl-video-caption { display: flex; justify-content: space-between; gap: 12px; }
        .gl-marquee { width: calc(100% + 192px); margin-left: -96px; padding: 24px 0; overflow: hidden; white-space: nowrap; }
        .gl-marquee h2 {
          display: inline-block;
          margin: 0;
          padding-left: 20px;
          font-family: "Space Grotesk", sans-serif;
          font-size: 8rem;
          line-height: 1;
          font-weight: 900;
          text-transform: uppercase;
          -webkit-text-stroke: 1px var(--gl-navy);
          color: transparent;
          animation: gl-marquee 20s linear infinite;
        }
        .gl-quote {
          padding: 48px 0;
          border-top: 2px solid var(--gl-navy);
          display: flex;
          flex-direction: column;
          gap: 48px;
        }
        .gl-quote-mark {
          height: 40px;
          font-family: "Space Grotesk", sans-serif;
          font-size: 7rem;
          font-weight: 700;
          line-height: .4;
          color: var(--gl-neon);
          -webkit-text-stroke: 2px var(--gl-navy);
        }
        .gl-quote blockquote {
          max-width: 1100px;
          margin: 0;
          font-family: "Space Grotesk", sans-serif;
          font-size: clamp(2rem,3.5vw,3.2rem);
          font-weight: 300;
          line-height: 1.15;
          letter-spacing: -.02em;
          text-transform: uppercase;
        }
        .gl-signature { align-self: flex-end; display: flex; flex-direction: column; align-items: flex-end; text-align: right; }
        .gl-signature-name { font-family: "Caveat", cursive; font-size: 3rem; font-weight: 600; line-height: 1; transform: rotate(-2deg); }
        .gl-signature-role { margin-top: 8px; font-family: "JetBrains Mono", monospace; font-size: 10px; text-transform: uppercase; letter-spacing: 2px; opacity: .65; }
        .gl-footer { padding: 72px 96px 96px; background: var(--gl-navy); color: #fff; }
        .gl-footer-grid { display: grid; grid-template-columns: 1.3fr .7fr .7fr 1.3fr; gap: 72px; }
        .gl-footer-brand { display: flex; flex-direction: column; align-items: flex-start; gap: 24px; }
        .gl-footer-tagline { max-width: 260px; margin: 0; font-size: .9rem; line-height: 1.5; opacity: .7; }
        .gl-footer-col h4 {
          margin: 0 0 24px;
          font-family: "JetBrains Mono", monospace;
          font-size: 11px;
          font-weight: 500;
          letter-spacing: 2px;
          text-transform: uppercase;
          color: var(--gl-neon);
        }
        .gl-footer-col ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 14px; }
        .gl-footer-col a { color: rgba(255,255,255,.85); text-decoration: none; }
        .gl-footer-col a:hover { color: var(--gl-neon); }
        .gl-footer-bottom {
          margin-top: 96px;
          padding-top: 24px;
          border-top: 1px solid rgba(255,255,255,.2);
          display: flex;
          justify-content: space-between;
          gap: 24px;
          font-family: "JetBrains Mono", monospace;
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 2px;
          opacity: .7;
        }
        .gl-footer-bottom a { color: inherit; text-decoration: none; }
        @keyframes gl-marquee { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }
        @media (max-width: 1023px) {
          .gl-nav { width: calc(100% - 32px); height: 64px; margin-top: 16px; padding: 8px 18px; }
          .gl-nav-links, .gl-clock { display: none; }
          .gl-menu-button { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; }
          .gl-nav-right { gap: 8px; }
          .gl-mobile-menu {
            position: absolute;
            top: 76px;
            left: 16px;
            right: 16px;
            z-index: 30;
            padding: 12px;
            border: 1px solid rgba(10,17,40,.1);
            border-radius: 20px;
            background: rgba(255,255,255,.96);
            box-shadow: 0 24px 48px rgba(10,17,40,.12);
          }
          .gl-mobile-menu a { display: flex; min-height: 44px; align-items: center; padding: 8px 12px; color: var(--gl-navy); text-decoration: none; }
          .gl-main { padding: 48px 32px 72px; }
          .gl-hero { min-height: 620px; }
          .gl-hero h1 { font-size: clamp(3.5rem,14vw,7rem); }
          .gl-hero-glass { width: 62%; padding: 32px; }
          .gl-about { gap: 48px; }
          .gl-footer { padding: 72px 32px; }
          .gl-footer-grid { grid-template-columns: 1.2fr .8fr .8fr; }
          .gl-footer-grid .gl-footer-col:last-child { grid-column: 1/-1; }
          .gl-marquee { width: calc(100% + 64px); margin-left: -32px; }
          .gl-marquee h2 { font-size: 5.5rem; }
        }
        @media (max-width: 700px) {
          .gl-nav-cta { display: none; }
          .gl-main { padding: 32px 16px 48px; }
          .gl-hero { min-height: 560px; padding-top: 32px; }
          .gl-hero h1 { font-size: clamp(3.2rem,16vw,5.5rem); }
          .gl-hero-glass { width: 100%; margin-top: 24px; padding: 28px 24px; border-radius: 28px; }
          .gl-services { grid-template-columns: 1fr; }
          .gl-service { min-height: 420px; }
          .gl-service:nth-child(even) { transform: none; }
          .gl-card-footer { opacity: 1; transform: none; }
          .gl-about { margin-top: 96px; padding: 64px 0; flex-direction: column; }
          .gl-about-media { width: 100%; }
          .gl-marquee { width: calc(100% + 32px); margin-left: -16px; }
          .gl-marquee h2 { font-size: 4rem; }
          .gl-quote { gap: 32px; }
          .gl-signature { align-self: flex-start; align-items: flex-start; text-align: left; }
          .gl-footer { padding: 64px 16px 32px; }
          .gl-footer-grid { grid-template-columns: 1fr 1fr; gap: 48px 24px; }
          .gl-footer-brand, .gl-footer-grid .gl-footer-col:last-child { grid-column: 1/-1; }
          .gl-footer-bottom { margin-top: 64px; flex-direction: column; }
        }
      `}</style>

      <div className="gl-page">
        <div className="gl-grid" aria-hidden="true" />

        <nav className="gl-nav" aria-label="Main navigation">
          <Link to="/" className="gl-brand-mark" aria-label="Grow-Link home" style={{ color: "#0A1128", textDecoration: "none" }}>
            <BrandMark />
          </Link>
          <div className="gl-nav-links">
            {navItems.map((item) => (
              <Link key={item.to} to={item.to} className="gl-nav-link">{item.label}</Link>
            ))}
          </div>
          <div className="gl-nav-right">
            <span className="gl-clock">Ecosystem // {clock}</span>
            <Link to="/auth" search={{ mode: "signup" as const }} className="gl-nav-cta">Join the Ecosystem</Link>
            <button
              type="button"
              className="gl-menu-button"
              aria-label={menuOpen ? "Close main menu" : "Open main menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </nav>
        {menuOpen && (
          <div className="gl-mobile-menu">
            {navItems.map((item) => (
              <Link key={item.to} to={item.to} onClick={() => setMenuOpen(false)}>{item.label}</Link>
            ))}
            <Link to="/auth" search={{ mode: "signup" as const }} onClick={() => setMenuOpen(false)}>Join the Ecosystem</Link>
          </div>
        )}

        <main className="gl-main" id="main-content">
          <section className="gl-hero">
            <h1>NextGen&apos;s<br />Connected<br />Growth</h1>
            <div className="gl-hero-glass">
              <p>Live well, fund your studies, get supported and start your career — all in one calm, connected place built around you.</p>
              <div className="gl-status">
                [001] INTEGRATED_SERVICES_READY<br />
                [002] STUDENT_IDENTITY_SECURE
              </div>
            </div>
          </section>

          <section className="gl-services" aria-label="Grow-Link ecosystem">
            {services.map((service) => (
              <Link key={service.code} to={service.to} className="gl-service">
                <span className="gl-card-number">{service.code}</span>
                <img className="gl-card-bg" src={service.image} alt={service.alt} />
                <span className="gl-card-scrim" aria-hidden="true" />
                <h2 className="gl-card-title">{service.title[0]}<br />{service.title[1]}</h2>
                <span className="gl-card-footer">
                  <span className="gl-card-message">{service.message}</span>
                  <span className="gl-card-action" aria-hidden="true"><ArrowRight size={24} strokeWidth={2.5} /></span>
                </span>
              </Link>
            ))}
          </section>

          <section className="gl-about">
            <div className="gl-about-copy">
              <div className="gl-eyebrow">[ ABOUT_GROW-LINK ]</div>
              <h2 className="gl-about-title">One Identity.<br />Endless<br />Growth.</h2>
              <p className="gl-about-desc">
                Grow-Link unites Student Living, Grow-Link Pay, Nexus Network and Success Thrive into one calm, connected ecosystem.
                A single secure student identity moves with you everywhere — from your first dorm key to your first career win.
              </p>
              <div className="gl-about-meta">
                [003] LIVING. PAYING. CONNECTING. THRIVING.<br />
                [004] BUILT FOR THE NEXT GENERATION
              </div>
            </div>
            <div className="gl-about-media">
              <CaptionedVideo
                className="gl-about-video"
                src={DEMO_VIDEOS[0].src}
                captions={DEMO_VIDEOS[0].captions}
                captionsBuiltIn={DEMO_VIDEOS[0].captionsBuiltIn}
                poster={DEMO_VIDEOS[0].poster}
                title={DEMO_VIDEOS[0].title}
              />
              <div className="gl-video-caption"><span>Ecosystem film // 2026</span><span>Life on Grow-Link</span></div>
            </div>
          </section>

          <div className="gl-marquee" aria-hidden="true">
            <h2>ONE PLATFORM • ONE IDENTITY • ONE STUDENT JOURNEY • ENDLESS OPPORTUNITIES • ONE PLATFORM • ONE IDENTITY • ONE STUDENT JOURNEY • ENDLESS OPPORTUNITIES • </h2>
          </div>

          <section className="gl-quote">
            <div className="gl-quote-mark">“</div>
            <blockquote>Grow-Link turned four years of student chaos into one calm, connected path — my home, my money, my people and my career finally moving in the same direction.</blockquote>
            <div className="gl-signature">
              <span className="gl-signature-name">Amara Diallo</span>
              <span className="gl-signature-role">Engineering Student — Class of 2025</span>
            </div>
          </section>
        </main>

        <footer className="gl-footer">
          <div className="gl-footer-grid">
            <div className="gl-footer-brand">
              <BrandMark footer />
              <p className="gl-footer-tagline">Live well, fund your studies, get supported and start your career — one calm, connected ecosystem built around you.</p>
            </div>
            <div className="gl-footer-col">
              <h4>Ecosystem</h4>
              <ul>
                <li><Link to="/living">Student Living</Link></li>
                <li><Link to="/pay">Grow-Link Pay</Link></li>
                <li><Link to="/nexus">Nexus Network</Link></li>
                <li><Link to="/thrive">Success Thrive</Link></li>
              </ul>
            </div>
            <div className="gl-footer-col">
              <h4>Company</h4>
              <ul>
                <li><Link to="/about">About Us</Link></li>
                <li><Link to="/solutions">Solutions</Link></li>
                <li><Link to="/contact">Contact</Link></li>
              </ul>
            </div>
            <div className="gl-footer-col">
              <h4>Get started</h4>
              <ul>
                <li><Link to="/demo">Watch the films</Link></li>
                <li><Link to="/contact" search={{ audience: "institution" as const }}>Request a demo</Link></li>
                <li><Link to="/auth" search={{ mode: "signup" as const }}>Join the ecosystem</Link></li>
              </ul>
            </div>
          </div>
          <div className="gl-footer-bottom">
            <span>© {new Date().getFullYear()} Grow-Link / NextGen Dept</span>
            <div>
              <Link to="/privacy-policy">Privacy Policy</Link>
              {"  /  "}
              <Link to="/terms-of-use">Terms of Service</Link>
            </div>
            <span>Johannesburg, South Africa</span>
          </div>
        </footer>
      </div>
    </>
  );
}
