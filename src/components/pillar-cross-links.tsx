import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ECOSYSTEM_PILLARS, pillarVars, type PillarKey } from "@/config/ecosystem";

/** Cross-links to the other sub-brands. Content and URLs come from src/config/ecosystem.ts. */
export function PillarCrossLinks({ current }: { current: PillarKey }) {
  const others = ECOSYSTEM_PILLARS.filter((p) => p.key !== current);

  return (
    <section
      aria-labelledby="ecosystem-crosslinks"
      className="border-t border-border bg-surface-tint"
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <h2
          id="ecosystem-crosslinks"
          className="font-serif text-2xl font-semibold text-primary sm:text-3xl"
        >
          Explore the rest of the ecosystem
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Four connected platforms — housing, funding, opportunity and student success — built to
          work together.
        </p>
        <ul className="mt-8 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((p) => (
            <li key={p.key} className="flex" style={pillarVars(p.key)}>
              <Card className="h-full w-full border-border/70 transition-shadow hover:border-pillar hover:shadow-md">
                <CardContent className="flex h-full flex-col p-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pillar-ink">
                    {p.sub}
                  </p>
                  <h3 className="mt-2 font-serif text-lg font-semibold text-primary">{p.name}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{p.blurb}</p>
                  <Link
                    to={p.href}
                    aria-label={`Visit ${p.name}`}
                    className="mt-4 inline-flex w-fit items-center gap-1 rounded-full bg-pillar px-3 py-1.5 text-sm font-semibold text-pillar-contrast transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:mt-auto"
                  >
                    Visit {p.sub} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>

      </div>
    </section>
  );
}
