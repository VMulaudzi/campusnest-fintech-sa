"use client";

import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";
import { useId, useState } from "react";

import { BrandLockup } from "@/components/brand-lockup";
import { cn } from "@/lib/utils";
import { BRAND_MARK_PATH } from "@/lib/brand";
import { ECOSYSTEM_CORE, ECOSYSTEM_PILLARS, pillarVars, type EcosystemPillar } from "@/config/ecosystem";

/** Visual ecosystem: the Grow-Link core surrounded by its four sub-brand lockups.
 *  All content, links and colours come from src/config/ecosystem.ts.
 *
 *  Each pillar card is a clickable hotspot. On desktop the card description is
 *  revealed on hover / focus; on touch devices the info button toggles it. */
export function EcosystemDiagram() {
  return (
    <section aria-labelledby="ecosystem-heading" className="relative">
      <div className="text-center">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-accent-ink sm:text-xs sm:tracking-[0.2em]">
          {ECOSYSTEM_CORE.eyebrow}
        </p>
        <h2
          id="ecosystem-heading"
          className="mt-2 text-balance font-serif text-2xl font-semibold text-primary sm:text-3xl lg:text-4xl"
        >
          {ECOSYSTEM_CORE.heading}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-pretty text-sm text-muted-foreground sm:text-base">
          {ECOSYSTEM_CORE.intro}
        </p>
      </div>

      <div className="relative mt-8 sm:mt-12">
        {/* Core */}
        <div className="mx-auto flex w-full max-w-[16rem] flex-col items-center rounded-3xl border border-border bg-card p-5 text-center shadow-soft sm:max-w-xs sm:p-6">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-logo-surface ring-1 ring-primary/10 sm:h-16 sm:w-16">
            <img
              src={BRAND_MARK_PATH}
              alt={ECOSYSTEM_CORE.name}
              className="h-10 w-10 object-contain sm:h-12 sm:w-12"
            />
          </span>
          <p className="mt-3 font-serif text-lg font-semibold text-primary sm:text-xl">
            {ECOSYSTEM_CORE.name}
          </p>
          <p className="text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-accent-ink sm:text-xs sm:tracking-[0.16em]">
            {ECOSYSTEM_CORE.tagline}
          </p>
        </div>

        {/* Connector: single spine on small screens, a branching rail from xl up.
            The rail mirrors the card grid (same 4 columns + gap) so every drop
            lands on its card centre at any container width. Purely decorative —
            the relationship is described for assistive tech just below. */}
        <p className="sr-only">
          {ECOSYSTEM_CORE.name} connects to four sub-brands:{" "}
          {ECOSYSTEM_PILLARS.map((p) => p.sub).join(", ")}.
        </p>
        <div aria-hidden="true" role="presentation" className="relative mx-auto h-8 sm:h-10 xl:h-12">
          <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-gradient-to-b from-accent/60 to-border xl:h-6" />
          <div className="absolute inset-x-0 top-6 hidden grid-cols-4 gap-5 xl:grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="relative h-6">
                <span
                  className={`absolute top-0 h-px bg-border ${
                    i === 0 ? "left-1/2 -right-5" : i === 3 ? "-left-5 right-1/2" : "-left-5 -right-5"
                  }`}
                />
                <span className="absolute left-1/2 top-0 h-6 w-px -translate-x-1/2 bg-border" />
              </div>
            ))}
          </div>
        </div>

        <ul
          aria-label="Grow-Link sub-brands"
          className="grid list-none gap-4 p-0 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4"
        >
          {ECOSYSTEM_PILLARS.map((n) => (
            <EcosystemCard key={n.key} n={n} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function EcosystemCard({ n }: { n: EcosystemPillar }) {
  const [expanded, setExpanded] = useState(false);
  const descId = useId();
  const overlayId = useId();
  const name = `Grow-Link ${n.sub}`;

  return (
    <li
      className="relative flex min-w-0"
      style={pillarVars(n.key)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded) {
          e.stopPropagation();
          setExpanded(false);
        }
      }}
    >
      <Link
        href={n.href}
        aria-label={`Explore ${name} — ${n.tagline}`}
        aria-describedby={descId}
        onFocus={() => setExpanded(true)}
        onBlur={() => setExpanded(false)}
        className={cn(
          "group relative flex h-full min-h-[15.5rem] w-full min-w-0 flex-col rounded-2xl border border-border bg-card p-5 shadow-soft transition",
          "hover:-translate-y-1 hover:border-pillar hover:shadow-ring",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:-translate-y-1 focus-visible:border-pillar",
          "sm:min-h-[17rem] sm:p-6",
        )}
      >
        <span
          className={cn(
            "mx-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-pillar-soft text-pillar-ink ring-1 ring-pillar/30 sm:h-11 sm:w-11",
          )}
        >
          {n.logoUrl ? (
            <img src={n.logoUrl} alt={`${name} logo`} className="h-6 w-6 object-contain" />
          ) : (
            <n.icon className="h-5 w-5" aria-hidden="true" />
          )}
        </span>

        <BrandLockup
          pillar={n.key}
          sub={n.sub}
          tagline={n.tagline}
          size="sm"
          className="mt-4"
          label={`${name} logo lockup — ${n.tagline}`}
        />

        {/* Hidden description for screen readers. */}
        <span id={descId} className="sr-only">
          {n.blurb}
        </span>

        {/* Hover / tap overlay with the short description. */}
        <div
          id={overlayId}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end rounded-b-2xl border-t border-border bg-card/95 p-5 pt-4 backdrop-blur transition-all duration-300 ease-out",
            "translate-y-2 opacity-0",
            "group-hover:translate-y-0 group-hover:opacity-100",
            "group-focus-within:translate-y-0 group-focus-within:opacity-100",
            expanded && "translate-y-0 opacity-100",
          )}
        >
          <p className="text-pretty text-sm text-muted-foreground">{n.blurb}</p>
          <span className="mt-4 inline-flex items-center gap-1 rounded-full bg-pillar px-3 py-1.5 text-sm font-semibold text-pillar-contrast">
            Explore
            <ArrowRight
              className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      </Link>

      {/* Touch info button: lives outside the link so it is a valid separate control
          and does not trigger navigation. */}
      <button
        type="button"
        aria-label={expanded ? `Hide description for ${name}` : `Show description for ${name}`}
        aria-expanded={expanded}
        aria-controls={overlayId}
        className={cn(
          "absolute right-2 top-2 z-10 grid h-11 w-11 min-h-11 min-w-11 place-items-center rounded-full border border-border bg-card/90 text-muted-foreground shadow-sm transition",
          "hover:border-pillar hover:text-pillar-ink",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "sm:right-3 sm:top-3",
          expanded && "border-pillar text-pillar-ink",
        )}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
    </li>
  );
}
