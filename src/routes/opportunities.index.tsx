import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CAREER_FIELDS, CAREER_FIELD_GROUPS, careerFieldLabel, opportunityInField, opportunityTypeLabel } from "@/lib/nexus-fields";
import { useMemo } from "react";
import { Search, X } from "lucide-react";
import { SiteLayout } from "@/components/site-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { OpportunityClosingBadge } from "@/components/opportunity-closing-badge";

type Row = {
  id: string;
  title: string;
  provider_org: string;
  type: string;
  sector: string | null;
  province: string | null;
  location: string | null;
  description: string | null;
  closes_at: string | null;
};

const SITE_URL = "https://campusnest-fintech-sa.lovable.app";
const TITLE = "Opportunities — bursaries, internships & graduate jobs | Grow-Link";
const DESCRIPTION =
  "Browse bursaries, internships, learnerships, apprenticeships, graduate programmes and jobs across teaching, social work, law, health, trades and every other field for South African students and graduates.";

const PER_PAGE_OPTIONS = [10, 25, 50, 100];

export const Route = createFileRoute("/opportunities/")({
  validateSearch: (search: Record<string, unknown>): { page: number; per: number; q: string; type: string; field?: string } => {
    const page = Number(search.page);
    const per = Number(search.per);
    const q = typeof search.q === "string" ? search.q : "";
    const rawType = typeof search.type === "string" ? search.type : "";
    const type = rawType.trim() || "all";
    return {
      page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
      per: PER_PAGE_OPTIONS.includes(per) ? per : 10,
      q: q.slice(0, 120),
      type,
      ...(typeof search.field === "string" && CAREER_FIELDS.some((f) => f.id === search.field)
        ? { field: search.field }
        : {}),
    };
  },
  loader: async () => {
    const { data, error } = await supabase
      .from("opportunities")
      .select("id, title, provider_org, type, sector, province, location, description, closes_at")
      .eq("is_active", true)
      .order("closes_at", { ascending: true, nullsFirst: false })
      .limit(200);
    if (error) throw new Error((error as Error).message);
    return { opportunities: (data ?? []) as Row[] };
  },
  head: ({ loaderData }) => {
    const url = `${SITE_URL}/opportunities`;
    const image = `${SITE_URL}/grow-link-logo.png`;
    const rows = loaderData?.opportunities ?? [];
    return {
      meta: [
        { title: TITLE },
        { name: "description", content: DESCRIPTION },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "Grow-Link" },
        { property: "og:title", content: TITLE },
        { property: "og:description", content: DESCRIPTION },
        { property: "og:url", content: url },
        { property: "og:image", content: image },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: TITLE },
        { name: "twitter:description", content: DESCRIPTION },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "Opportunities",
            description: DESCRIPTION,
            url,
            mainEntity: {
              "@type": "ItemList",
              itemListElement: rows.slice(0, 20).map((o, i) => ({
                "@type": "ListItem",
                position: i + 1,
                url: `${SITE_URL}/opportunities/${o.id}`,
                name: o.title,
              })),
            },
          }),
        },
      ],
    };
  },
  component: OpportunitiesIndex,
  errorComponent: OpportunitiesError,
  notFoundComponent: () => (
    <Shell>
      <h1 className="font-serif text-3xl font-semibold">No opportunities found</h1>
    </Shell>
  ),
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <SiteLayout>
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">{children}</section>
    </SiteLayout>
  );
}

function OpportunitiesError({ error, reset }: { error: unknown; reset: () => void }) {
  const navigate = useNavigate({ from: "/opportunities/" });
  return (
    <Shell>
      <h1 className="font-serif text-3xl font-semibold">Couldn’t load opportunities</h1>
      <p className="mt-3 text-muted-foreground">{(error as Error).message}</p>
      <Button
        className="mt-6"
        onClick={() => {
          navigate({ to: "/opportunities", search: { page: 1, per: 10, q: "", type: "all" } });
          reset();
        }}
      >
        Try again
      </Button>
    </Shell>
  );
}

function OpportunitiesIndex() {
  const { opportunities } = Route.useLoaderData() as { opportunities: Row[] };
  const { page, per, q, type, field } = Route.useSearch();
  const navigate = useNavigate({ from: "/opportunities/" });

  type Search = { page: number; per: number; q: string; type: string; field?: string };
  const updateSearch = (patch: Partial<Search>) =>
    navigate({ search: (prev: Search) => ({ ...prev, ...patch, page: 1 }), replace: true });
  const setPage = (next: number) =>
    navigate({ search: (prev: Search) => ({ ...prev, page: next }) });
  const setPer = (next: number) =>
    navigate({ search: (prev: Search) => ({ ...prev, per: next, page: 1 }) });

  const types = useMemo(
    () => Array.from(new Set(opportunities.map((o) => o.type))).sort() as string[],
    [opportunities],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return opportunities.filter((o) => {
      if (type !== "all" && o.type !== type) return false;
      if (field && !opportunityInField(o, field)) return false;
      if (!needle) return true;
      return [o.title, o.provider_org, o.sector, o.province, o.location]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [opportunities, q, type, field]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / per));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * per;
  const rows = filtered.slice(start, start + per);

  const activeFilters = [
    q.trim() && { key: "q", label: `Search: "${q.trim()}"` },
    type !== "all" && { key: "type", label: `Type: ${opportunityTypeLabel(type)}` },
    field && { key: "field", label: `Field: ${careerFieldLabel(field)}` },
  ].filter(Boolean) as { key: string; label: string }[];

  const clearFilter = (key: "q" | "type" | "field") => {
    if (key === "q") updateSearch({ q: "" });
    else if (key === "field") updateSearch({ field: undefined });
    else updateSearch({ type: "all" });
  };
  const clearAll = () => updateSearch({ q: "", type: "all", field: undefined });

  return (
    <Shell>
      <div className="gl-public-photo-band mb-8">
        <img
          src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?q=85&w=1600&auto=format&fit=crop"
          alt="Students and employers collaborating"
          className="h-full w-full object-cover"
        />
        <span>Where your future begins</span>
      </div>
      <h1 className="font-serif text-4xl font-semibold text-primary">Opportunities</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">{DESCRIPTION}</p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          value={q}
          onChange={(e) => updateSearch({ q: e.target.value })}
          placeholder="Search by title, provider, sector or province"
          className="sm:max-w-sm"
          aria-label="Search opportunities"
        />
        <select
          value={field ?? ""}
          onChange={(e) => updateSearch({ field: e.target.value || undefined })}
          aria-label="Filter by career field"
          className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:max-w-xs"
        >
          <option value="">All career fields</option>
          {CAREER_FIELD_GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {CAREER_FIELDS.filter((f) => f.group === g).map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={type === "all" ? "default" : "outline"}
            onClick={() => updateSearch({ type: "all" })}
          >
            All
          </Button>
          {types.map((t) => (
            <Button
              key={t}
              size="sm"
              variant={type === t ? "default" : "outline"}
              onClick={() => updateSearch({ type: t })}
            >
              {opportunityTypeLabel(t)}
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {activeFilters.map((f) => (
          <Badge
            key={f.key}
            variant="secondary"
            className="flex items-center gap-1 pr-1"
          >
            {f.label}
            <button
              type="button"
              onClick={() => clearFilter(f.key as "q" | "type" | "field")}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-foreground/10"
              aria-label={`Clear ${f.key} filter`}
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        {activeFilters.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={clearAll}
            className="text-muted-foreground hover:text-foreground"
          >
            Clear all filters
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {filtered.length === 0
            ? "0 opportunities"
            : `Showing ${start + 1}–${start + rows.length} of ${filtered.length} ${
                filtered.length === 1 ? "opportunity" : "opportunities"
              }`}
        </p>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Results per page
          <select
            value={per}
            onChange={(e) => setPer(Number(e.target.value))}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            aria-label="Results per page"
          >
            {PER_PAGE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>


      {rows.length === 0 ? (
        <div className="mt-12 flex flex-col items-center rounded-xl border border-dashed border-border bg-muted/30 px-6 py-14 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-muted">
            <Search className="h-6 w-6 text-muted-foreground" />
          </div>
          <h2 className="mt-5 font-serif text-xl font-semibold text-foreground">
            {activeFilters.length > 0 ? "No matching opportunities" : "No open opportunities"}
          </h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            {activeFilters.length > 0
              ? "We couldn’t find any opportunities that match your current filters. Try adjusting your search or clearing the filters below."
              : "There are no active opportunities listed right now. Check back soon, or browse the full archive once new listings are published."}
          </p>
          {activeFilters.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {activeFilters.map((f) => (
                <Badge
                  key={f.key}
                  variant="secondary"
                  className="flex items-center gap-1 pr-1"
                >
                  {f.label}
                  <button
                    type="button"
                    onClick={() => clearFilter(f.key as "q" | "type" | "field")}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-foreground/10"
                    aria-label={`Clear ${f.key} filter`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              <Button size="sm" variant="outline" onClick={clearAll}>
                Clear all filters
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 grid gap-4">
          {rows.map((o) => {
            return (
              <Card key={o.id} className="border-border/70">
                <CardContent className="grid gap-5 p-0 sm:grid-cols-[180px_1fr]">
                  <img
                    src="https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=800&auto=format&fit=crop"
                    alt="Students collaborating"
                    loading="lazy"
                    className="h-full min-h-44 w-full object-cover"
                  />
                  <div className="p-6 pl-0">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {o.provider_org}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-primary">
                    <Link
                      to="/opportunities/$id"
                      params={{ id: o.id }}
                      className="hover:underline"
                    >
                      {o.title}
                    </Link>
                  </h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge variant="secondary">{opportunityTypeLabel(o.type)}</Badge>
                    {o.sector && <Badge variant="outline">{o.sector}</Badge>}
                    {o.province && <Badge variant="outline">{o.province}</Badge>}
                    {o.location && <Badge variant="outline">{o.location}</Badge>}
                  </div>
                  {o.description && (
                    <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">
                      {o.description}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button asChild size="sm">
                      <Link to="/opportunities/$id" params={{ id: o.id }}>
                        View details
                      </Link>
                    </Button>
                    <OpportunityClosingBadge closesAt={o.closes_at} />
                  </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <nav
          className="mt-8 flex flex-wrap items-center justify-between gap-3"
          aria-label="Pagination"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => setPage(safePage - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {safePage} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage(safePage + 1)}
          >
            Next
          </Button>
        </nav>
      )}

    </Shell>
  );
}
