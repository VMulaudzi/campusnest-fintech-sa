import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { amenitiesOf, useSignedPhotos } from "@/lib/accommodation-photos";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { MembersOnlyGate } from "@/components/members-only-gate";
import { ArrowLeft, DoorOpen, ImageOff, Loader2, MapPin, ShieldCheck } from "lucide-react";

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

const SELECT =
  "id, name, address, description, photos, total_rooms, distance_from_campus_km, campus_id, has_wifi, has_backup_power, has_study_areas, has_security_24_7, has_daily_meals, has_transport_service";

export const Route = createFileRoute("/living/residences/$id")({
  head: () => ({
    meta: [
      { title: "Accredited residence — Grow-Link Student Living" },
      {
        name: "description",
        content:
          "Sign in to a Grow-Link account to view photos, address, room counts and amenities for this accredited student residence.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: () => (
    <Shell>
      <h1 className="font-serif text-2xl font-semibold text-primary">
        Could not load this residence
      </h1>
      <p className="mt-2 text-muted-foreground">Please try again in a moment.</p>
    </Shell>
  ),
  notFoundComponent: () => (
    <Shell>
      <h1 className="font-serif text-2xl font-semibold text-primary">Residence not found</h1>
      <p className="mt-2 text-muted-foreground">
        This residence is not published or is no longer accredited.
      </p>
    </Shell>
  ),
  component: ResidenceDetailRoute,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <Button asChild variant="ghost" size="sm" className="mb-6">
        <Link to="/living/residences">
          <ArrowLeft className="mr-1 h-4 w-4" /> All residences
        </Link>
      </Button>
      {children}
    </div>
  );
}

function Gallery({
  photos,
  name,
  accommodationId,
}: {
  photos: string[];
  name: string;
  accommodationId: string;
}) {
  const signed = useSignedPhotos(photos, accommodationId);
  const [active, setActive] = useState<string | null>(null);

  if (photos.length === 0) {
    return (
      <div className="flex aspect-[16/9] w-full items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <ImageOff className="mr-2 h-5 w-5" /> No photos published yet
      </div>
    );
  }

  const [hero, ...rest] = photos;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => signed.data?.[hero] && setActive(signed.data[hero])}
          className="overflow-hidden rounded-lg bg-muted sm:col-span-2"
        >
          {signed.data?.[hero] ? (
            <img
              src={signed.data[hero]}
              alt={`${name} building exterior`}
              className="aspect-[4/3] w-full object-cover transition-transform hover:scale-[1.02]"
            />
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </button>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-1">
          {rest.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => signed.data?.[p] && setActive(signed.data[p])}
              className="overflow-hidden rounded-lg bg-muted"
            >
              {signed.data?.[p] ? (
                <img
                  src={signed.data[p]}
                  alt={`${name} photo`}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover transition-transform hover:scale-[1.02]"
                />
              ) : (
                <div className="aspect-[4/3] w-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      <Dialog open={Boolean(active)} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent className="max-w-3xl p-2">
          {active && (
            <img
              src={active}
              alt={`${name} enlarged photo`}
              className="w-full rounded-md object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ResidenceDetailRoute() {
  return (
    <MembersOnlyGate
      title="Sign in to view this residence"
      description="Residence details are available to registered Grow-Link accounts — students, universities, bursary funders, accommodation providers and staff."
    >
      <ResidenceDetail />
    </MembersOnlyGate>
  );
}

function ResidenceDetail() {
  const { id } = Route.useParams();
  const q = useQuery({
    queryKey: ["residence", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations_public")
        .select(SELECT)
        .eq("id", id)
        .eq("accreditation_status", "accredited")
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as unknown as Residence | null;
    },
  });

  // Every hook runs before the early returns below (Rules of Hooks).
  const campusId = q.data?.campus_id ?? null;
  const campus = useQuery({
    queryKey: ["residence-campus", campusId],
    enabled: Boolean(campusId),
    queryFn: async () =>
      (
        await supabase
          .from("campuses")
          .select("id, name, city, province")
          .eq("id", campusId!)
          .maybeSingle()
      ).data,
  });

  if (q.isLoading) {
    return (
      <Shell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </Shell>
    );
  }
  if (q.error) {
    return (
      <Shell>
        <h1 className="font-serif text-2xl font-semibold text-primary">
          Could not load this residence
        </h1>
        <p className="mt-2 text-muted-foreground">Please try again in a moment.</p>
      </Shell>
    );
  }
  if (!q.data) {
    return (
      <Shell>
        <h1 className="font-serif text-2xl font-semibold text-primary">Residence not found</h1>
        <p className="mt-2 text-muted-foreground">
          This residence is not published or is no longer accredited.
        </p>
      </Shell>
    );
  }
  const r = q.data;

  const amenities = amenitiesOf(r);

  return (
    <Shell>
      <p className="text-xs font-semibold uppercase tracking-wider text-success-ink">
        Grow-Link Student Living
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-serif text-3xl font-semibold text-primary sm:text-4xl">{r.name}</h1>
        <Badge className="bg-success text-success-foreground">
          <ShieldCheck className="mr-1 h-3 w-3" /> Accredited
        </Badge>
      </div>
      <p className="mt-3 flex items-start gap-1 text-muted-foreground">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {r.address ?? "Address on request"}
          {campus.data
            ? ` · ${campus.data.name}${campus.data.city ? `, ${campus.data.city}` : ""}`
            : ""}
          {r.distance_from_campus_km != null
            ? ` · ${r.distance_from_campus_km} km from campus`
            : ""}
        </span>
      </p>

      <div className="mt-8">
        <h2 className="mb-3 font-serif text-xl font-semibold text-primary">Photo gallery</h2>
        <Gallery photos={(r.photos ?? []).filter(Boolean)} name={r.name} accommodationId={r.id} />
      </div>

      <Card className="mt-8">
        <CardContent className="space-y-4 p-6">
          <p className="flex items-center gap-2 text-sm">
            <DoorOpen className="h-4 w-4 text-muted-foreground" />
            {r.total_rooms ?? 0} room{r.total_rooms === 1 ? "" : "s"}
          </p>
          {r.description && <p className="text-sm text-muted-foreground">{r.description}</p>}
          {amenities.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {amenities.map((a) => (
                <Badge key={a} variant="outline" className="font-normal">
                  {a}
                </Badge>
              ))}
            </div>
          )}
          <Button asChild>
            <Link to="/portal/housing/apply" search={{ accommodation: r.id }}>
              Apply for this residence
            </Link>
          </Button>
        </CardContent>
      </Card>
    </Shell>
  );
}
