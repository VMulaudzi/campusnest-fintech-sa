import { OpportunityApplyButton } from "@/components/opportunity-apply-button";
import { OpportunityClosingBadge } from "@/components/opportunity-closing-badge";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { SiteLayout } from "@/components/site-layout";
import { trackOpportunityClick, trackOpportunityView } from "@/lib/opportunity-tracking";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Opportunity = {
  id: string;
  title: string;
  provider_org: string;
  type: string;
  sector: string | null;
  province: string | null;
  location: string | null;
  description: string | null;
  application_url: string | null;
  opens_at: string | null;
  closes_at: string | null;
  documents_required: string[];
};

const SITE_URL = "https://campusnest-fintech-sa.lovable.app";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/opportunities/$id")({
  loader: async ({ params }) => {
    if (!UUID_RE.test(params.id)) throw notFound();
    const { data, error } = await supabase
      .from("opportunities")
      .select(
        "id, title, provider_org, type, sector, province, location, description, application_url, opens_at, closes_at, documents_required",
      )
      .eq("id", params.id)
      .eq("is_active", true)
      .maybeSingle();
    // A deleted row, an unpublished one, or one hidden by RLS all come back as null.
    if (error || !data) throw notFound();
    return { opportunity: data as Opportunity };
  },
  head: ({ params, loaderData }) => {
    const url = `${SITE_URL}/opportunities/${params.id}`;
    if (!loaderData) {
      return {
        meta: [
          { title: "Opportunity unavailable — Grow-Link" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const o = loaderData.opportunity;
    const title = `${o.title} — ${o.provider_org} | Grow-Link`;
    const description =
      (o.description ?? `${o.type} opportunity with ${o.provider_org}.`).slice(0, 155);
    const image = `${SITE_URL}/grow-link-logo.png`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:image", content: image },
        { property: "og:site_name", content: "Grow-Link" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "JobPosting",
            title: o.title,
            description,
            url,
            datePosted: o.opens_at ?? undefined,
            validThrough: o.closes_at ?? undefined,
            employmentType: o.type,
            hiringOrganization: { "@type": "Organization", name: o.provider_org },
            jobLocation: o.location || o.province
              ? {
                  "@type": "Place",
                  address: {
                    "@type": "PostalAddress",
                    addressLocality: o.location ?? undefined,
                    addressRegion: o.province ?? undefined,
                    addressCountry: "ZA",
                  },
                }
              : undefined,
          }),
        },
      ],
    };
  },

  component: OpportunityDetail,
  errorComponent: OpportunityError,
  notFoundComponent: OpportunityNotFound,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <SiteLayout>
      <section className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        {children}
      </section>
    </SiteLayout>
  );
}

function OpportunityNotFound() {
  return (
    <Shell>
      <img
        src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?q=85&w=1400&auto=format&fit=crop"
        alt="Students and professionals collaborating"
        className="mb-8 aspect-[16/7] w-full object-cover"
      />
      <h1 className="font-serif text-3xl font-semibold">Opportunity not available</h1>
      <p className="mt-3 text-muted-foreground">
        This listing has been removed, closed, or is not visible to your account.
      </p>
      <Button asChild className="mt-6">
        <Link to="/portal/nexus">Browse opportunities</Link>
      </Button>
    </Shell>
  );
}

function OpportunityError({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  return (
    <Shell>
      <h1 className="font-serif text-3xl font-semibold">Something went wrong</h1>
      <p className="mt-3 text-muted-foreground">{(error as Error).message}</p>
      <Button
        className="mt-6"
        onClick={() => {
          router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </Shell>
  );
}

function fmt(d: string | null) {
  return d ? new Date(d).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" }) : null;
}

function OpportunityDetail() {
  const { opportunity: o } = Route.useLoaderData();
  useEffect(() => {
    trackOpportunityView(o.id);
  }, [o.id]);
  const opens = fmt(o.opens_at);

  return (
    <Shell>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{o.provider_org}</p>
      <h1 className="mt-2 font-serif text-4xl font-semibold">{o.title}</h1>

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="secondary">{o.type}</Badge>
        {o.sector && <Badge variant="outline">{o.sector}</Badge>}
        {o.province && <Badge variant="outline">{o.province}</Badge>}
        {o.location && <Badge variant="outline">{o.location}</Badge>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        {opens && <span>Opens {opens}.</span>}
        <OpportunityClosingBadge closesAt={o.closes_at} />
      </div>

      {o.description && (
        <div className="mt-8 whitespace-pre-wrap text-base leading-relaxed">{o.description}</div>
      )}

      {o.documents_required?.length > 0 && (
        <div className="mt-8">
          <h2 className="font-serif text-xl font-semibold">Documents required</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
            {o.documents_required.map((d: string) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-10 flex flex-wrap gap-3">
        {o.application_url && (
          <span onClickCapture={() => trackOpportunityClick(o.id)}>
            <OpportunityApplyButton url={o.application_url} title={o.title} size="default" />
          </span>
        )}
        <Button asChild variant="outline">
          <Link to="/portal/nexus">Back to opportunities</Link>
        </Button>
      </div>
    </Shell>
  );
}
