import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  Check,
  CircleDollarSign,
  Download,
  Expand,
  GraduationCap,
  Grid2X2,
  Handshake,
  HeartHandshake,
  Home,
  Landmark,
  Menu,
  Presentation,
  ShieldCheck,
  Target,
  Users,
  WalletCards,
  X,
  Zap,
} from "lucide-react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { BRAND_LOGO_URL } from "@/lib/brand";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
  slide: z.coerce.number().int().min(1).max(10).catch(1),
  view: z.enum(["slide", "grid"]).catch("slide"),
  print: z.preprocess((value) => value === "" || value === "true" || value === true, z.boolean()).catch(false),
});

export const Route = createFileRoute("/commercial-presentation")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Grow-Link commercial presentation — Connected student success" },
      { name: "description", content: "Grow-Link's commercial proposition and go-to-market strategy for universities, residences, funders and student partners." },
      { property: "og:title", content: "Grow-Link commercial presentation" },
      { property: "og:description", content: "One trusted operating layer for the South African student journey." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CommercialPresentation,
});

type Slide = { title: string; content: ReactNode };

const SOURCE_MARKET = "PMG, Parliamentary student accommodation colloquium, 28 Aug 2026";
const SOURCE_ANALYTICS = "Grow-Link production analytics, 6 Sep–6 Oct 2026";

function CommercialPresentation() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [menuOpen, setMenuOpen] = useState(false);
  const touchStart = useRef<number | null>(null);
  const slides = useMemo(() => buildSlides(), []);
  const current = Math.min(Math.max(search.slide, 1), slides.length);

  const setSlide = (slide: number) => {
    const next = Math.min(Math.max(slide, 1), slides.length);
    void navigate({ search: (prev) => ({ ...prev, slide: next, view: "slide" }), replace: true });
  };

  useEffect(() => {
    if (search.print) {
      const timer = setTimeout(() => window.print(), 600);
      return () => clearTimeout(timer);
    }
  }, [search.print]);

  useEffect(() => {
    document.title = `${current}/${slides.length} — ${slides[current - 1]?.title ?? "Grow-Link"}`;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === " ") setSlide(current + 1);
      if (event.key === "ArrowLeft") setSlide(current - 1);
      if (event.key.toLowerCase() === "g") void navigate({ search: (prev) => ({ ...prev, view: prev.view === "grid" ? "slide" : "grid" }), replace: true });
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, navigate, slides]);

  const present = async () => {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  };

  if (search.print) {
    return <main className="commercial-print">{slides.map((slide, index) => <SlideFrame key={slide.title} index={index + 1} total={slides.length}>{slide.content}</SlideFrame>)}</main>;
  }

  return (
    <main
      className="commercial-deck-shell"
      onTouchStart={(event) => { touchStart.current = event.changedTouches[0]?.clientX ?? null; }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        const end = event.changedTouches[0]?.clientX;
        if (start === null || end === undefined || Math.abs(end - start) < 60) return;
        setSlide(end < start ? current + 1 : current - 1);
      }}
    >
      <header className="commercial-deck-toolbar">
        <Link to="/" className="flex min-w-0 items-center gap-3" aria-label="Return to Grow-Link home">
          <img src={BRAND_LOGO_URL} alt="" className="h-9 w-auto" />
          <span className="hidden text-sm font-semibold text-foreground sm:inline">Commercial presentation</span>
        </Link>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon" onClick={() => void navigate({ search: (prev) => ({ ...prev, view: prev.view === "grid" ? "slide" : "grid" }), replace: true })} title="Overview">
            <Grid2X2 className="h-4 w-4" /><span className="sr-only">Overview</span>
          </Button>
          <Button variant="ghost" size="icon" onClick={() => void navigate({ search: (prev) => ({ ...prev, print: true }), replace: false })} title="Save as PDF">
            <Download className="h-4 w-4" /><span className="sr-only">Save as PDF</span>
          </Button>
          <Button variant="ghost" size="icon" onClick={() => void present()} title="Present fullscreen">
            <Expand className="h-4 w-4" /><span className="sr-only">Present fullscreen</span>
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setMenuOpen((open) => !open)} title="Slide list">
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}<span className="sr-only">Slide list</span>
          </Button>
        </div>
      </header>

      {search.view === "grid" ? (
        <div className="commercial-grid-view">
          {slides.map((slide, index) => (
            <button key={slide.title} type="button" className="commercial-grid-item" onClick={() => setSlide(index + 1)}>
              <div className="commercial-grid-slide"><ScaledSlide index={index + 1} total={slides.length}>{slide.content}</ScaledSlide></div>
              <span>{index + 1}. {slide.title}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="commercial-slide-stage">
          <ScaledSlide index={current} total={slides.length}>{slides[current - 1]?.content}</ScaledSlide>
          <div className="commercial-slide-controls">
            <Button variant="secondary" size="icon" disabled={current === 1} onClick={() => setSlide(current - 1)}><ArrowLeft className="h-4 w-4" /><span className="sr-only">Previous slide</span></Button>
            <span className="tabular-nums">{current} / {slides.length}</span>
            <Button variant="secondary" size="icon" disabled={current === slides.length} onClick={() => setSlide(current + 1)}><ArrowRight className="h-4 w-4" /><span className="sr-only">Next slide</span></Button>
          </div>
        </div>
      )}

      {menuOpen ? (
        <aside className="commercial-slide-menu" aria-label="Presentation slides">
          <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Slides</p>
          <nav className="space-y-1">
            {slides.map((slide, index) => (
              <button key={slide.title} type="button" onClick={() => { setSlide(index + 1); setMenuOpen(false); }} className={cn("w-full rounded-md px-3 py-2 text-left text-sm", current === index + 1 ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                <span className="mr-2 tabular-nums opacity-70">{String(index + 1).padStart(2, "0")}</span>{slide.title}
              </button>
            ))}
          </nav>
        </aside>
      ) : null}
    </main>
  );
}

function SlideFrame({ children, index, total }: { children: ReactNode; index: number; total: number }) {
  return (
    <section className="commercial-slide-content">
      {children}
      <footer className="absolute bottom-8 left-14 right-14 flex items-center justify-between text-[20px] text-current opacity-60">
        <span>Grow-Link · Confidential commercial presentation · October 2026</span>
        <span className="tabular-nums">{String(index).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
      </footer>
    </section>
  );
}

function ScaledSlide({ children, index, total }: { children: ReactNode; index: number; total: number }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => setScale(Math.min(viewport.clientWidth / 1920, viewport.clientHeight / 1080));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={viewportRef} className="commercial-slide-viewport">
      <div className="commercial-scaled-slide" style={{ "--deck-scale": scale } as CSSProperties}>
        <SlideFrame index={index} total={total}>{children}</SlideFrame>
      </div>
    </div>
  );
}

function Kicker({ children, tone = "mint" }: { children: ReactNode; tone?: "mint" | "navy" }) {
  return <p className={cn("commercial-kicker", tone === "mint" ? "text-accent" : "text-primary")}>{children}</p>;
}

function IconTile({ icon: Icon, label, copy }: { icon: typeof Home; label: string; copy: string }) {
  return (
    <div className="commercial-feature">
      <div className="commercial-icon"><Icon /></div>
      <div><h3>{label}</h3><p>{copy}</p></div>
    </div>
  );
}

function buildSlides(): Slide[] {
  return [
    {
      title: "One link for growth",
      content: (
        <div className="commercial-hero-slide">
          <div className="commercial-hero-copy">
            <Kicker>Commercial presentation · South Africa</Kicker>
            <h1>One link for<br /><span>student growth.</span></h1>
            <p>Grow-Link connects accommodation, funding, student support and opportunity in one trusted operating layer.</p>
            <div className="commercial-audience"><span>Universities</span><span>Residences</span><span>Funders</span><span>Students</span></div>
          </div>
          <div className="commercial-hero-brand">
            <img src={BRAND_LOGO_URL} alt="Grow-Link" />
            <div className="commercial-orbit"><GraduationCap /><Building2 /><Landmark /><BriefcaseBusiness /></div>
          </div>
        </div>
      ),
    },
    {
      title: "The coordination gap",
      content: (
        <div className="commercial-light-slide">
          <Kicker tone="navy">The problem</Kicker>
          <h2>A student journey split across inboxes, spreadsheets and disconnected decisions.</h2>
          <div className="commercial-problem-grid">
            <div className="commercial-problem-flow">
              {[
                ["01", "Find a safe bed"], ["02", "Prove funding"], ["03", "Sign a lease"], ["04", "Resolve issues"], ["05", "Reach opportunity"],
              ].map(([n, label]) => <div key={n}><strong>{n}</strong><span>{label}</span></div>)}
            </div>
            <div className="commercial-quote-panel">
              <p>“Student accommodation is inseparable from access to education.”</p>
              <span>Parliamentary higher-education colloquium, 2026</span>
              <div className="commercial-stat-pair"><strong>362,381</strong><small>university-sector beds demanded in a 2019 provision survey</small></div>
              <div className="commercial-source">Source: {SOURCE_MARKET}</div>
            </div>
          </div>
        </div>
      ),
    },
    {
      title: "The Grow-Link ecosystem",
      content: (
        <div className="commercial-dark-slide">
          <Kicker>One platform · Four connected services</Kicker>
          <h2>Every hand-off becomes a shared workflow.</h2>
          <div className="commercial-ecosystem-grid">
            <IconTile icon={Home} label="Student Living" copy="Applications, bed-level allocation, leases, maintenance, accreditation and residence operations." />
            <IconTile icon={WalletCards} label="Grow-Link Pay" copy="Funded-list matching, approvals, scheduled releases, statements and an auditable payment trail." />
            <IconTile icon={BriefcaseBusiness} label="Nexus" copy="Bursaries, internships, jobs, mentoring and gap-funding requests linked to the student journey." />
            <IconTile icon={HeartHandshake} label="Thrive" copy="Academic, personal, financial and wellbeing support with early-warning visibility." />
          </div>
        </div>
      ),
    },
    {
      title: "Value by stakeholder",
      content: (
        <div className="commercial-light-slide">
          <Kicker tone="navy">Commercial value</Kicker>
          <h2>One system. A different win for every participant.</h2>
          <div className="commercial-value-grid">
            {[
              [GraduationCap, "Students", "Choose accommodation, accept leases and track applications, payments, maintenance and deadlines."],
              [Landmark, "Universities", "See linked residences, occupancy, funded lists, leases and full accreditation approvals."],
              [Building2, "Providers", "Convert applicants, allocate beds, run maintenance, manage contractors and reconcile payments."],
              [CircleDollarSign, "Funders", "Compare funded lists, control approvals and follow money through a traceable workflow."],
              [BriefcaseBusiness, "Employers", "Reach students through structured opportunities and measurable application stages."],
              [Handshake, "Partners", "Deliver services against real jobs, quotations, invoices, ratings and proof of payment."],
            ].map(([Icon, label, copy]) => <IconTile key={String(label)} icon={Icon as typeof Home} label={String(label)} copy={String(copy)} />)}
          </div>
        </div>
      ),
    },
    {
      title: "Built for trust",
      content: (
        <div className="commercial-trust-slide">
          <div>
            <Kicker>Operational trust</Kicker>
            <h2>Control the process without losing the human journey.</h2>
            <p className="commercial-lead">Grow-Link is designed around scoped access, visible decisions and evidence at every critical step.</p>
          </div>
          <div className="commercial-trust-list">
            {[
              [ShieldCheck, "Role-scoped access", "Each institution, landlord and funder sees only the students and buildings relevant to them."],
              [Check, "Decision trails", "Application, accreditation, funding and payment actions carry reviewer status and timestamps."],
              [Zap, "Faster coordination", "Bulk lists, digital approvals, signed leases and notifications replace repeated follow-ups."],
              [BarChart3, "Live operating view", "Occupancy, vacancies, maintenance ageing and funding progress become visible in one place."],
            ].map(([Icon, label, copy]) => <IconTile key={String(label)} icon={Icon as typeof Home} label={String(label)} copy={String(copy)} />)}
          </div>
        </div>
      ),
    },
    {
      title: "Commercial model",
      content: (
        <div className="commercial-light-slide">
          <Kicker tone="navy">Commercial model</Kicker>
          <h2>Recurring platform revenue, aligned with successful placements.</h2>
          <div className="commercial-pricing-grid">
            <div className="commercial-price-card featured"><span>Provider platform</span><strong>R500</strong><small>per building / month</small><p>Residence operations, student workflows, reporting and linked service management.</p></div>
            <div className="commercial-price-card"><span>Student placement</span><strong>R100</strong><small>per successful placement</small><p>Aligned to a student moving from application to an accepted residence placement.</p></div>
            <div className="commercial-price-card"><span>Channel partners</span><strong>R700</strong><small>per month</small><p>Reseller programme with placement and assessment commissions governed by the agreed schedule.</p></div>
          </div>
          <p className="commercial-note">Commercial terms shown are the current Grow-Link model and remain subject to signed partner agreements.</p>
        </div>
      ),
    },
    {
      title: "Go-to-market strategy",
      content: (
        <div className="commercial-dark-slide">
          <Kicker>Go-to-market</Kicker>
          <h2>Win the network through anchor institutions and residence supply.</h2>
          <div className="commercial-gtm">
            {[
              ["1", "Land an anchor", "Secure one university housing or student-affairs team around a defined campus workflow."],
              ["2", "Onboard supply", "Bring linked residences onto bed, lease, maintenance and accreditation operations."],
              ["3", "Activate students", "Use approved residence lists, QR enrolment, WhatsApp and campus ambassadors."],
              ["4", "Expand value", "Add funding, Thrive and Nexus once the housing relationship is operating."],
            ].map(([n, title, copy]) => <div key={n}><strong>{n}</strong><h3>{title}</h3><p>{copy}</p></div>)}
          </div>
          <div className="commercial-callout">Start narrow: one institution, two to five residences, one intake cycle, one shared scorecard.</div>
        </div>
      ),
    },
    {
      title: "90-day marketing plan",
      content: (
        <div className="commercial-light-slide">
          <Kicker tone="navy">90-day marketing plan</Kicker>
          <h2>Sell with proof, not reach alone.</h2>
          <div className="commercial-roadmap">
            <div><span>Days 1–30</span><h3>Build the proof pack</h3><ul><li>One institutional demonstration</li><li>Residence onboarding checklist</li><li>Security and POPIA one-pager</li><li>Three stakeholder email sequences</li></ul></div>
            <div><span>Days 31–60</span><h3>Open targeted conversations</h3><ul><li>University housing and student affairs</li><li>Accredited residence providers</li><li>Funders and bursary administrators</li><li>Sector associations and regional forums</li></ul></div>
            <div><span>Days 61–90</span><h3>Turn pilots into referrals</h3><ul><li>Publish verified workflow outcomes</li><li>Ask partners for introductions</li><li>Activate campus ambassadors</li><li>Test tightly targeted LinkedIn ads</li></ul></div>
          </div>
          <div className="commercial-channel-strip"><span>Direct outreach</span><span>Live demos</span><span>Partner referrals</span><span>WhatsApp</span><span>LinkedIn</span><span>Search content</span></div>
        </div>
      ),
    },
    {
      title: "Measure what converts",
      content: (
        <div className="commercial-metrics-slide">
          <div className="commercial-metrics-copy">
            <Kicker>Commercial scorecard</Kicker>
            <h2>Track movement from interest to live operations.</h2>
            <p>Current traffic is early-stage and mostly direct, so the first objective is qualified partner conversations—not mass awareness.</p>
            <div className="commercial-analytics"><strong>57</strong><span>visits</span><strong>439</strong><span>page views</span><strong>7.7</strong><span>pages per visit</span></div>
            <small>{SOURCE_ANALYTICS}. Visits are sessions, not unique people.</small>
          </div>
          <div className="commercial-funnel">
            {[
              ["Partner conversations", "Weekly"], ["Live demonstrations", "Monthly"], ["Pilot agreements", "Per quarter"], ["Residences onboarded", "Per intake"], ["Students placed", "Per cohort"], ["Renewal & expansion", "Annually"],
            ].map(([label, timing], index) => <div key={label} style={{ width: `${100 - index * 9}%` }}><span>{label}</span><small>{timing}</small></div>)}
          </div>
        </div>
      ),
    },
    {
      title: "The next link",
      content: (
        <div className="commercial-close-slide">
          <img src={BRAND_LOGO_URL} alt="Grow-Link" />
          <Kicker>Proposed next step</Kicker>
          <h2>Choose one campus.<br />Connect the full journey.</h2>
          <p>A 60-minute working session to define the pilot institution, linked residences, intake workflow, decision owners and success measures.</p>
          <div className="commercial-close-actions"><span><Target />Define pilot</span><span><Users />Name owners</span><span><Presentation />Run demo</span></div>
          <div className="commercial-demo-links">
            <Link to="/contact" search={{ audience: "institution" as const }}>Institution demo</Link>
            <Link to="/contact" search={{ audience: "funder" as const }}>Funder demo</Link>
          </div>
          <a href="mailto:institution@grow-link.co.za">institution@grow-link.co.za</a>
          <strong>www.grow-link.co.za</strong>
        </div>
      ),
    },
  ];
}