import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { amenitiesOf, useSignedPhotos } from "@/lib/accommodation-photos";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MembersOnlyGate } from "@/components/members-only-gate";
import { Loader2, MapPin, ShieldCheck, DoorOpen, Search } from "lucide-react";

export const Route = createFileRoute("/living/residences/")({
  head: () => ({
    meta: [
      { title: "Browse accredited student residences — Grow-Link" },
      {
        name: "description",
        content:
          "Browse accredited student accommodation on Grow-Link: photos, address, number of rooms and amenities for every managed residence near your campus.",
      },
      { property: "og:title", content: "Browse accredited student residences — Grow-Link" },
      {
        property: "og:description",
        content:
          "Photos, address, room counts and amenities for every accredited residence managed on Grow-Link.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResidencesRoute,
});

type Residence = {
  id: string;
  name: string;
  address: string | null;
  description: string | null;
  photos: string[] | null;
  total_rooms: number | null;
  distance_from_campus_km: number | null;
  campus_id: string | null;
  has_wifi: boolean | null;
  has_backup_power: boolean | null;
  has_study_areas: boolean | null;
  has_security_24_7: boolean | null;
  has_daily_meals: boolean | null;
  has_transport_service: boolean | null;
};

function PhotoStrip({
  photos,
  name,
  accommodationId,
}: {
  photos: string[];
  name: string;
  accommodationId?: string;
}) {
  const signed = useSignedPhotos(photos, accommodationId);
  if (photos.length === 0) {
    return (
      <img
        src="https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?q=80&w=900&auto=format&fit=crop"
        alt={`${name} student residence`}
        loading="lazy"
        className="aspect-[4/3] w-full object-cover sm:w-56"
      />
    );
  }
  const [hero, ...rest] = photos;
  return (
    <div className="w-full shrink-0 sm:w-56">
      <div className="overflow-hidden rounded-md bg-muted">
        {signed.data?.[hero] ? (
          <img
            src={signed.data[hero]}
            alt={`${name} exterior`}
            loading="lazy"
            className="aspect-[4/3] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[4/3] items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      {rest.length > 0 && (
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {rest.slice(0, 3).map((p) => (
            <div key={p} className="overflow-hidden rounded bg-muted">
              {signed.data?.[p] ? (
                <img
                  src={signed.data[p]}
                  alt={`${name} photo`}
                  loading="lazy"
                  className="aspect-square w-full object-cover"
                />
              ) : (
                <div className="aspect-square w-full" />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ResidencesRoute() {
  return (
    <MembersOnlyGate>
      <ResidencesPage />
    </MembersOnlyGate>
  );
}

function ResidencesPage() {
  const [term, setTerm] = useState("");
  const [universityId, setUniversityId] = useState("all");

  const unis = useQuery({
    queryKey: ["residences-universities"],
    queryFn: async () =>
      (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });

  const q = useQuery({
    queryKey: ["residences"],
    queryFn: async () => {
      const [accR, campR, linkR] = await Promise.all([
        supabase
          .from("accommodations_public")
          .select(
            "id, name, address, description, photos, total_rooms, distance_from_campus_km, campus_id, has_wifi, has_backup_power, has_study_areas, has_security_24_7, has_daily_meals, has_transport_service",
          )
          .eq("accreditation_status", "accredited")
          .order("name"),
        supabase.from("campuses").select("id, name, city, province, university_id"),
        supabase.from("accommodation_universities").select("accommodation_id, university_id"),
      ]);
      if (accR.error) throw accR.error;
      return {
        residences: (accR.data ?? []) as Residence[],
        campuses: campR.data ?? [],
        links: linkR.data ?? [],
      };
    },
  });

  const campusById = useMemo(
    () => new Map((q.data?.campuses ?? []).map((c) => [c.id, c])),
    [q.data?.campuses],
  );

  const unisByAccommodation = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of q.data?.links ?? []) {
      if (!l.accommodation_id || !l.university_id) continue;
      const set = m.get(l.accommodation_id) ?? new Set<string>();
      set.add(l.university_id);
      m.set(l.accommodation_id, set);
    }
    return m;
  }, [q.data?.links]);

  const filtered = useMemo(() => {
    const t = term.trim().toLowerCase();
    return (q.data?.residences ?? []).filter((r) => {
      const campus = r.campus_id ? campusById.get(r.campus_id) : null;
      if (universityId !== "all") {
        const linked = unisByAccommodation.get(r.id);
        const matches =
          campus?.university_id === universityId || Boolean(linked?.has(universityId));
        if (!matches) return false;
      }
      if (!t) return true;
      return [r.name, r.address, campus?.name, campus?.city]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(t));
    });
  }, [q.data?.residences, campusById, unisByAccommodation, term, universityId]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-success-ink">
        Grow-Link Student Living
      </p>
      <h1 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">
        Browse accredited residences
      </h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Every residence below is accredited and managed on Grow-Link. Compare photos, location, room
        counts and amenities, then apply straight from the listing.
      </p>

      <Card className="mt-8">
        <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
          <div>
            <Label htmlFor="residence-search">Search</Label>
            <Input
              id="residence-search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Residence name, suburb or campus"
            />
          </div>
          <div>
            <Label>University</Label>
            <Select value={universityId} onValueChange={setUniversityId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All universities</SelectItem>
                {(unis.data ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {q.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="mt-8">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No accredited residences match your search yet.
            <div className="mt-4">
              <Button asChild variant="outline" size="sm">
                <Link to="/living/find">
                  <Search className="mr-1 h-4 w-4" /> Search wider
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-8 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-primary">
            {filtered.length} residence{filtered.length === 1 ? "" : "s"}
          </h2>
          {filtered.map((r) => {
            const campus = r.campus_id ? campusById.get(r.campus_id) : null;
            const amenities = amenitiesOf(r);
            return (
              <Card key={r.id} className="border-border/70">
                <CardContent className="flex flex-col gap-5 p-5 sm:flex-row">
                  <Link to="/living/residences/$id" params={{ id: r.id }} className="shrink-0">
                    <PhotoStrip
                      photos={(r.photos ?? []).slice(0, 4)}
                      name={r.name}
                      accommodationId={r.id}
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/living/residences/$id"
                        params={{ id: r.id }}
                        className="font-semibold text-primary underline underline-offset-2"
                      >
                        {r.name}
                      </Link>
                      <Badge className="bg-success text-success-foreground">
                        <ShieldCheck className="mr-1 h-3 w-3" /> Accredited
                      </Badge>
                    </div>

                    <p className="mt-1 flex items-start gap-1 text-sm text-muted-foreground">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {r.address ?? "Address on request"}
                        {campus ? ` · ${campus.name}` : ""}
                        {r.distance_from_campus_km != null
                          ? ` · ${r.distance_from_campus_km} km from campus`
                          : ""}
                      </span>
                    </p>
                    <p className="mt-2 flex items-center gap-1 text-sm">
                      <DoorOpen className="h-3.5 w-3.5 text-muted-foreground" />
                      {r.total_rooms ?? 0} room{r.total_rooms === 1 ? "" : "s"}
                    </p>
                    {r.description && (
                      <p className="mt-2 text-sm text-muted-foreground">{r.description}</p>
                    )}
                    {amenities.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {amenities.map((a) => (
                          <Badge key={a} variant="outline" className="font-normal">
                            {a}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <Link to="/living/residences/$id" params={{ id: r.id }}>
                          View photos & details
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link to="/portal/housing/apply" search={{ accommodation: r.id }}>
                          Apply for this residence
                        </Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
