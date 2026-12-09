import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Brain,
  CalendarDays,
  Linkedin,
  Compass,
  GraduationCap,
  LifeBuoy,
  ListChecks,
  Search,
  Target,
  MessageCircle,
  Sparkles,
  User,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { MATCH_MIN_SCORE, isOpportunityExpired, stillOpenFilter } from "@/lib/nexus-match";
import { OpportunityClosingBadge } from "@/components/opportunity-closing-badge";
import { OpportunityApplyButton } from "@/components/opportunity-apply-button";
import {
  ASSISTANCE_CATEGORIES,
  CAREER_FIELDS,
  CAREER_FIELD_GROUPS,
  careerFieldLabel,
  choiceOrdinal,
  cleanAssistanceChoices,
  disciplineChoiceBoost,
  opportunityInField,
  opportunityTypeLabel,
  typesForAssistance,
} from "@/lib/nexus-fields";
import { useServerFn } from "@tanstack/react-start";
import { computeMyMatches, dailyRecommendation, explainEligibility } from "@/lib/nexus.functions";
import { useEffect, useMemo, useState } from "react";
import { trackOpportunityImpressions } from "@/lib/opportunity-tracking";
import { toast } from "sonner";

export const Route = createFileRoute("/portal/nexus/")({
  head: () => ({
    meta: [{ title: "Grow-Link Nexus — Opportunities" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Match = {
  id: string;
  score: number;
  reason: string | null;
  opportunity: {
    id: string;
    title: string;
    provider_org: string;
    type: string;
    sector: string | null;
    province: string | null;
    application_url: string | null;
    closes_at: string | null;
    description: string | null;
  } | null;
};

function Page() {
  const qc = useQueryClient();
  const compute = useServerFn(computeMyMatches);
  const daily = useServerFn(dailyRecommendation);
  const explain = useServerFn(explainEligibility);

  const { data: profile } = useQuery({
    queryKey: ["my-nexus-profile"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase
        .from("student_profiles")
        .select("*")
        .eq("user_id", u.user.id)
        .maybeSingle();
      return data;
    },
  });

  const helpWanted = cleanAssistanceChoices(profile?.assistance_types ?? []);
  const helpTypes = typesForAssistance(helpWanted);

  const { data: scoredMatches, isLoading } = useQuery({
    queryKey: ["my-matches"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunity_matches")
        // !inner drops matches whose listing was deleted; is_active drops unpublished ones.
        .select(
          "id, score, reason, opportunity:opportunities!inner(id, title, provider_org, type, sector, province, application_url, closes_at, description)",
        )
        .eq("opportunities.is_active", true)
        .order("score", { ascending: false })
        .limit(300);
      if (error) throw error;
      // Listings whose closing date has passed are never shown as matches.
      return ((data ?? []) as Match[]).filter(
        (m) => !isOpportunityExpired(m.opportunity?.closes_at),
      );
    },
  });
  // Strong matches (85%+) for the general list; lower scores still feed the per-category lists.
  const matches = useMemo(
    () => (scoredMatches ?? []).filter((m) => m.score >= MATCH_MIN_SCORE).slice(0, 20),
    [scoredMatches],
  );

  // Fallback pool so the page never shows "0 matches": recent active listings
  // across every opportunity type, ranked by a light client-side heuristic.
  const { data: pool } = useQuery({
    queryKey: ["nexus-approximate-pool", helpTypes.join(",")],
    enabled: profile !== undefined,
    queryFn: async () => {
      let query = supabase
        .from("opportunities")
        .select(
          "id, title, provider_org, type, sector, province, application_url, closes_at, description",
        )
        .eq("is_active", true)
        .or(stillOpenFilter());
      // Listings from every category the student asked for, so none comes back empty.
      if (helpTypes.length) query = query.in("type", helpTypes as never);
      const { data, error } = await query
        .order("closes_at", { ascending: true, nullsFirst: false })
        .limit(helpTypes.length ? 300 : 60);
      if (error) throw error;
      return data ?? [];
    },
  });

  const [recText, setRecText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [interest, setInterest] = useState<string>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const runCompute = useMutation({
    mutationFn: async () => await compute({}),
    onSuccess: (r) => {
      toast.success(`Matched against ${r?.total ?? 0} opportunities`);
      qc.invalidateQueries({ queryKey: ["my-matches"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const runDaily = async () => {
    setBusy(true);
    try {
      const r = await daily({});
      setRecText(r.text);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runExplain = async (id: string) => {
    try {
      const r = await explain({ data: { opportunityId: id } });
      setExplanations((s) => ({ ...s, [id]: r.explanation }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  useEffect(() => {
    const ids = (matches ?? []).map((m) => m.opportunity?.id).filter(Boolean) as string[];
    void trackOpportunityImpressions(ids);
  }, [matches]);

  const trackApply = useMutation({
    mutationFn: async (opportunityId: string) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { error } = await supabase.from("opportunity_applications").upsert(
        {
          user_id: u.user.id,
          opportunity_id: opportunityId,
          status: "applied",
          applied_at: new Date().toISOString(),
        },
        { onConflict: "user_id,opportunity_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => toast.success("Tracked as applied"),
    onError: (e: Error) => toast.error(e.message),
  });

  // Heuristic "approximate" ranking for listings the matcher has not scored yet.
  const matchedIds = new Set(matches.map((m) => m.opportunity?.id).filter(Boolean) as string[]);
  const scoredIds = new Set(
    (scoredMatches ?? []).map((m) => m.opportunity?.id).filter(Boolean) as string[],
  );
  const choices: string[] = profile?.discipline_choices ?? [];
  const terms = [
    profile?.field_of_study,
    profile?.qualification,
    ...(profile?.career_interests ?? []),
    ...(profile?.skills ?? []),
  ]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());

  const approximate = (pool ?? [])
    .filter((o) => !matchedIds.has(o.id))
    .map((o) => {
      const hay =
        `${o.title} ${o.provider_org} ${o.sector ?? ""} ${o.description ?? ""}`.toLowerCase();
      let score = 45;
      score += disciplineChoiceBoost(o, choices);
      if (terms.some((t) => t.length > 2 && hay.includes(t))) score += 25;
      if (
        profile?.province &&
        o.province &&
        o.province.toLowerCase() === String(profile.province).toLowerCase()
      )
        score += 15;
      if (o.closes_at && new Date(o.closes_at) > new Date()) score += 5;
      return { ...o, approxScore: Math.min(score, 80) };
    })
    .sort((a, b) => b.approxScore - a.approxScore);

  // Show a spread across every opportunity type so no category comes back empty.
  const byType = new Map<string, typeof approximate>();
  for (const o of approximate) {
    const list = byType.get(o.type) ?? [];
    if (list.length < 4) list.push(o);
    byType.set(o.type, list);
  }
  const approxGroups = Array.from(byType.entries());

  // Career fields to search within — the full Nexus catalogue (teaching, social
  // work, law, trades and more), with a count of listings currently in each.
  const allListings = [
    ...((scoredMatches ?? []).map((m) => m.opportunity).filter(Boolean) as NonNullable<
      Match["opportunity"]
    >[]),
    ...(pool ?? []),
  ];
  const fieldCounts = new Map<string, number>();
  for (const f of CAREER_FIELDS) {
    const ids = new Set(allListings.filter((o) => opportunityInField(o, f.id)).map((o) => o.id));
    fieldCounts.set(f.id, ids.size);
  }

  const needle = q.trim().toLowerCase();
  const inArea = (o: {
    title: string;
    provider_org: string;
    sector: string | null;
    province: string | null;
    description: string | null;
    type: string;
  }) => {
    if (interest !== "all" && !opportunityInField(o, interest)) return false;
    if (!needle) return true;
    return `${o.title} ${o.provider_org} ${o.sector ?? ""} ${o.province ?? ""} ${o.type} ${o.description ?? ""}`
      .toLowerCase()
      .includes(needle);
  };

  const visibleMatches = (matches ?? []).filter((m) => m.opportunity && inArea(m.opportunity));
  const visibleGroups = approxGroups
    .map(([type, list]) => [type, list.filter(inArea)] as const)
    .filter(([, list]) => list.length > 0);

  // One list per category the student asked for: AI-scored listings first, then
  // listings not scored yet (approximate), each filtered by the search above.
  const categorySections = ASSISTANCE_CATEGORIES.filter((c) => helpWanted.includes(c.id)).map(
    (cat) => {
      const scored: Listing[] = (scoredMatches ?? [])
        .filter(
          (m) => m.opportunity && cat.types.includes(m.opportunity.type) && inArea(m.opportunity),
        )
        .map((m) => ({ ...m.opportunity!, score: m.score, reason: m.reason, approx: false }));
      const approx: Listing[] = approximate
        .filter((o) => !scoredIds.has(o.id) && cat.types.includes(o.type) && inArea(o))
        .map((o) => ({ ...o, score: o.approxScore, reason: null, approx: true }));
      return { cat, items: [...scored, ...approx] };
    },
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
              Grow-Link Nexus
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              smart opportunities matched to your profile.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/portal/nexus/profile">
                <User className="h-4 w-4 mr-1" /> My profile
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/linkedin">
                <Linkedin className="h-4 w-4 mr-1" /> LinkedIn builder
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/alumni">
                <GraduationCap className="h-4 w-4 mr-1" /> Alumni &amp; mentors
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/coach" search={{ mode: "career" }}>
                <MessageCircle className="h-4 w-4 mr-1" /> Career coach
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/study-plan">
                <CalendarDays className="h-4 w-4 mr-1" /> Study plan
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/assignment-help">
                <ListChecks className="h-4 w-4 mr-1" /> Assignment help
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/academic-goals">
                <Target className="h-4 w-4 mr-1" /> Academic goals
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/portal/nexus/gap-funding">
                <LifeBuoy className="h-4 w-4 mr-1" /> Gap funding
              </Link>
            </Button>
            <Button onClick={() => runCompute.mutate()} disabled={runCompute.isPending}>
              <Sparkles className="h-4 w-4 mr-1" />{" "}
              {runCompute.isPending ? "Matching…" : "Recompute matches"}
            </Button>
          </div>
        </div>
      </div>

      {!profile?.qualification && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-4 text-sm">
            Complete your{" "}
            <Link to="/portal/nexus/profile" className="underline font-medium">
              student profile
            </Link>{" "}
            so we can match you to bursaries and jobs.
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="font-serif flex items-center gap-2">
            <Search className="h-5 w-5 text-violet" /> Search by area of interest
          </CardTitle>
          <CardDescription>
            Filter your matches and the wider list by keyword or career field.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Teaching, social work, law, electrician, nursing, Gauteng…"
            aria-label="Search opportunities by area of interest"
          />
          {choices.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Your disciplines:</span>
              {choices.map((c, i) => (
                <Button
                  key={c}
                  type="button"
                  size="sm"
                  variant={interest === c ? "default" : "outline"}
                  aria-pressed={interest === c}
                  className="h-7 px-2 text-xs"
                  onClick={() => setInterest(interest === c ? "all" : c)}
                >
                  {choiceOrdinal(i)}: {careerFieldLabel(c)}
                </Button>
              ))}
            </div>
          )}
          <select
            value={interest}
            onChange={(e) => setInterest(e.target.value)}
            aria-label="Filter by career field"
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:max-w-md"
          >
            <option value="all">All career fields</option>
            {CAREER_FIELD_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {CAREER_FIELDS.filter((f) => f.group === g).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label} ({fieldCounts.get(f.id) ?? 0})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Covers professions such as teaching, social work, law and nursing, plus technical and
            vocational trades, TVET and artisan programmes.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif flex items-center gap-2">
            <Brain className="h-5 w-5 text-violet" /> Today's recommendation
          </CardTitle>
          <CardDescription>
            Personalised briefing on the opportunities that matter now.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {recText ? (
            <div className="whitespace-pre-wrap rounded bg-muted/40 p-3 text-sm">{recText}</div>
          ) : (
            <p className="text-sm text-muted-foreground">Tap the button for a fresh briefing.</p>
          )}
          <Button size="sm" onClick={runDaily} disabled={busy}>
            {busy ? "Generating…" : "Generate briefing"}
          </Button>
        </CardContent>
      </Card>

      {helpWanted.length === 0 && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-4 text-sm">
            Tell us what you want help with — bursaries, internships, jobs, graduate programmes and
            more — on{" "}
            <Link to="/portal/nexus/profile" className="underline font-medium">
              your profile
            </Link>
            , and you'll get a separate list of matches for each.
          </CardContent>
        </Card>
      )}

      {helpWanted.length > 0 && (
        <div className="space-y-5">
          <div>
            <h2 className="font-serif text-lg font-semibold flex items-center gap-2">
              <Compass className="h-5 w-5 text-violet" /> Your matches by category
            </h2>
            <p className="text-sm text-muted-foreground">
              One list for each thing you asked for help with.{" "}
              <Link to="/portal/nexus/profile" className="underline">
                Change categories
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categorySections.map(({ cat, items }) => (
              <a
                key={cat.id}
                href={`#help-${cat.id}`}
                className="rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
              >
                {cat.label} ({items.length})
              </a>
            ))}
          </div>
          {categorySections.map(({ cat, items }) => {
            const shown = expanded[cat.id] ? items : items.slice(0, 6);
            return (
              <section key={cat.id} id={`help-${cat.id}`} className="scroll-mt-20">
                <h3 className="mb-2 text-base font-semibold">
                  {cat.label}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    · {items.length} found
                  </span>
                </h3>
                {items.length === 0 ? (
                  <Card>
                    <CardContent className="p-4 text-sm text-muted-foreground">
                      No open {cat.label.toLowerCase()} match this search right now. We'll show new
                      ones here as they're added.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {shown.map((o) => (
                      <ListingCard
                        key={o.id}
                        o={o}
                        explanation={explanations[o.id]}
                        onTrack={() => trackApply.mutate(o.id)}
                        onExplain={() => runExplain(o.id)}
                      />
                    ))}
                  </div>
                )}
                {items.length > 6 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => setExpanded((s) => ({ ...s, [cat.id]: !s[cat.id] }))}
                  >
                    {expanded[cat.id] ? "Show fewer" : `Show all ${items.length}`}
                  </Button>
                )}
              </section>
            );
          })}
        </div>
      )}

      {helpWanted.length === 0 && (
        <div>
          <h2 className="font-serif text-lg font-semibold mb-3 flex items-center gap-2">
            <Compass className="h-5 w-5 text-violet" /> Strong matches (85%+)
          </h2>
          {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {!isLoading && visibleMatches.length === 0 && (
            <Card>
              <CardContent className="p-6 text-sm text-muted-foreground text-center">
                Nothing currently reaches the 85% match threshold for this search. Tap "Recompute
                matches" above, or browse the close matches below.
              </CardContent>
            </Card>
          )}

          <div className="grid gap-3">
            {visibleMatches.map((m) => (
              <Card key={m.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge className="bg-primary/90">{m.score}% match</Badge>
                        <Badge variant="secondary">
                          {m.opportunity ? opportunityTypeLabel(m.opportunity.type) : ""}
                        </Badge>
                        <OpportunityClosingBadge closesAt={m.opportunity?.closes_at} />
                      </div>
                      <h3 className="mt-1 font-medium">
                        {m.opportunity ? (
                          <Link
                            to="/opportunities/$id"
                            params={{ id: m.opportunity.id }}
                            className="hover:underline focus-visible:underline"
                          >
                            {m.opportunity.title}
                          </Link>
                        ) : null}
                      </h3>
                      <div className="text-sm text-muted-foreground">
                        {m.opportunity?.provider_org}
                        {m.opportunity?.sector ? ` · ${m.opportunity.sector}` : ""}
                      </div>
                      {m.reason && (
                        <p className="mt-1 text-xs text-muted-foreground italic">Why: {m.reason}</p>
                      )}
                      {explanations[m.opportunity?.id ?? ""] && (
                        <div className="mt-2 whitespace-pre-wrap rounded bg-muted/40 p-2 text-xs">
                          {explanations[m.opportunity!.id]}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1">
                      {m.opportunity && (
                        <Button asChild size="sm" variant="outline">
                          <Link to="/opportunities/$id" params={{ id: m.opportunity.id }}>
                            View details
                          </Link>
                        </Button>
                      )}
                      {m.opportunity?.application_url ? (
                        <OpportunityApplyButton
                          url={m.opportunity.application_url}
                          title={m.opportunity.title}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Original link coming soon
                        </span>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => m.opportunity && trackApply.mutate(m.opportunity.id)}
                      >
                        Track applied
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => m.opportunity && runExplain(m.opportunity.id)}
                      >
                        Explain
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {helpWanted.length === 0 && visibleGroups.length > 0 && (
        <div>
          <h2 className="font-serif text-lg font-semibold mb-1 flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-violet" /> Close matches to explore
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Below the 85% threshold, but worth a look — across bursaries, internships, learnerships,
            apprenticeships, work placements, graduate programmes and jobs.
          </p>
          <div className="space-y-5">
            {visibleGroups.map(([type, list]) => (
              <div key={type}>
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
                  {opportunityTypeLabel(type)}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {list.map((o) => (
                    <Card key={o.id}>
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline">~{o.approxScore}% approx.</Badge>
                          <OpportunityClosingBadge closesAt={o.closes_at} />
                        </div>
                        <h4 className="mt-1 font-medium">
                          <Link
                            to="/opportunities/$id"
                            params={{ id: o.id }}
                            className="hover:underline focus-visible:underline"
                          >
                            {o.title}
                          </Link>
                        </h4>
                        <div className="text-sm text-muted-foreground">
                          {o.provider_org}
                          {o.sector ? ` · ${o.sector}` : ""}
                          {o.province ? ` · ${o.province}` : ""}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link to="/opportunities/$id" params={{ id: o.id }}>
                              View details
                            </Link>
                          </Button>
                          <OpportunityApplyButton url={o.application_url} title={o.title} />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type Listing = NonNullable<Match["opportunity"]> & {
  score: number;
  reason: string | null;
  approx: boolean;
};

function ListingCard({
  o,
  explanation,
  onTrack,
  onExplain,
}: {
  o: Listing;
  explanation?: string;
  onTrack: () => void;
  onExplain: () => void;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 flex-wrap">
          {o.approx ? (
            <Badge variant="outline">~{o.score}% approx.</Badge>
          ) : (
            <Badge
              className={o.score >= MATCH_MIN_SCORE ? "bg-primary/90" : ""}
              variant={o.score >= MATCH_MIN_SCORE ? "default" : "secondary"}
            >
              {o.score}% match
            </Badge>
          )}
          <Badge variant="secondary">{opportunityTypeLabel(o.type)}</Badge>
          <OpportunityClosingBadge closesAt={o.closes_at} />
        </div>
        <h4 className="mt-1 font-medium">
          <Link
            to="/opportunities/$id"
            params={{ id: o.id }}
            className="hover:underline focus-visible:underline"
          >
            {o.title}
          </Link>
        </h4>
        <div className="text-sm text-muted-foreground">
          {o.provider_org}
          {o.sector ? ` · ${o.sector}` : ""}
          {o.province ? ` · ${o.province}` : ""}
        </div>
        {o.reason && <p className="mt-1 text-xs text-muted-foreground italic">Why: {o.reason}</p>}
        {explanation && (
          <div className="mt-2 whitespace-pre-wrap rounded bg-muted/40 p-2 text-xs">
            {explanation}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/opportunities/$id" params={{ id: o.id }}>
              View details
            </Link>
          </Button>
          <OpportunityApplyButton url={o.application_url} title={o.title} />
          <Button size="sm" variant="outline" onClick={onTrack}>
            Track applied
          </Button>
          {!o.approx && (
            <Button size="sm" variant="ghost" onClick={onExplain}>
              Explain
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
