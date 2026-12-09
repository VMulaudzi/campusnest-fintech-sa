import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { findAccommodations, type FinderListing } from "@/lib/living.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, MapPin, Sparkles, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/living/find")({
  head: () => ({
    meta: [
      { title: "Find student accommodation near your campus — Grow-Link" },
      { name: "description", content: "Search accredited managed residences and researched private student accommodation by university, campus, room type, distance and budget." },
      { property: "og:title", content: "Find student accommodation — Grow-Link Student Living" },
      { property: "og:description", content: "Tell us your university, campus and budget and we'll surface managed residences plus nearby options." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FindPage,
});

const ROOM_TYPES = ["single", "sharing_double", "sharing_triple", "ensuite"];

function FindPage() {
  const run = useServerFn(findAccommodations);
  const [busy, setBusy] = useState(false);
  const [listings, setListings] = useState<FinderListing[] | null>(null);
  const [roomType, setRoomType] = useState("single");

  const unis = useQuery({
    queryKey: ["public-universities"],
    queryFn: async () => {
      const { data } = await supabase.from("universities").select("id, name").order("name");
      return data ?? [];
    },
  });

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const { data: sess } = await supabase.auth.getSession();
    if (!sess.session) {
      toast.info("Please sign in to search for accommodation.");
      window.location.assign(`/auth?redirect=${encodeURIComponent("/living/find")}`);
      return;
    }
    setBusy(true);
    try {
      const res = await run({
        data: {
          universityName: String(fd.get("university") ?? ""),
          campusName: String(fd.get("campus") ?? ""),
          roomType,
          maxDistanceKm: fd.get("distance") ? Number(fd.get("distance")) : undefined,
          maxMonthlyBudget: fd.get("budget") ? Number(fd.get("budget")) : undefined,
          notes: String(fd.get("notes") ?? ""),
        },
      });
      setListings(res.listings);
      if (res.listings.length === 0) toast.info("No options found — try widening the distance or budget.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Search failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <div className="gl-public-photo-band mb-8">
        <img
          src="https://images.unsplash.com/photo-1564013799919-ab600027ffc6?q=85&w=1600&auto=format&fit=crop"
          alt="Student residence exterior"
          className="h-full w-full object-cover"
        />
        <span>Find a place that feels like yours</span>
      </div>
      <p className="text-xs font-semibold uppercase tracking-wider text-success-ink">Grow-Link Student Living</p>
      <h1 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">Find accommodation</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Accredited residences managed on Grow-Link are shown first. We then research additional options
        around your campus so you can compare before you commit.
      </p>

      <Card className="mt-8">
        <CardContent className="p-6">
          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="university">University</Label>
              <Input id="university" name="university" list="uni-list" required aria-required="true" placeholder="e.g. University of Johannesburg" />
              <datalist id="uni-list">
                {(unis.data ?? []).map((u) => <option key={u.id} value={u.name} />)}
              </datalist>
            </div>
            <div>
              <Label htmlFor="campus">Campus</Label>
              <Input id="campus" name="campus" placeholder="e.g. Auckland Park Kingsway" />
            </div>
            <div>
              <Label htmlFor="room-type">Room type</Label>
              <Select value={roomType} onValueChange={setRoomType}>
                <SelectTrigger id="room-type" aria-label="Room type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROOM_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{t.replace(/_/g, " ")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="distance">Max distance from campus (km)</Label>
              <Input id="distance" name="distance" type="number" min="0" step="0.5" placeholder="5" />
            </div>
            <div>
              <Label htmlFor="budget">Max monthly budget (R)</Label>
              <Input id="budget" name="budget" type="number" min="0" step="100" placeholder="4500" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="notes">Anything else?</Label>
              <Input id="notes" name="notes" placeholder="Wi-Fi, meals included, female-only, shuttle service…" />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy} className="bg-success text-success-foreground hover:bg-success">
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Search accommodation
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {listings && (
        <div className="mt-10 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-primary">{listings.length} option{listings.length === 1 ? "" : "s"}</h2>
          {listings.map((l, i) => (
            <Card key={`${l.name}-${i}`} className="border-border/70">
              <CardContent className="grid gap-5 p-5 sm:grid-cols-[180px_1fr]">
                <img
                  src={l.source === "managed"
                    ? "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?q=80&w=900&auto=format&fit=crop"
                    : "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?q=80&w=900&auto=format&fit=crop"}
                  alt={`${l.name} accommodation`}
                  loading="lazy"
                  className="aspect-[4/3] h-full min-h-36 w-full object-cover sm:aspect-auto"
                />
                <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-primary">{l.name}</h3>
                      {l.source === "managed" ? (
                        <Badge className="bg-success text-success-foreground"><ShieldCheck className="mr-1 h-3 w-3" /> Managed &amp; accredited</Badge>
                      ) : (
                        <Badge variant="secondary"><Sparkles className="mr-1 h-3 w-3" /> Suggested</Badge>
                      )}
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5" /> {l.area}
                      {l.distance_km != null && <> · {l.distance_km} km from campus</>}
                    </p>
                  </div>
                  {(l.price_from || l.price_to) && (
                    <div className="text-right text-sm">
                      <div className="font-semibold text-primary">
                        R{l.price_from ?? "?"}{l.price_to ? ` – R${l.price_to}` : ""}
                      </div>
                      <div className="text-muted-foreground">per month</div>
                    </div>
                  )}
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{l.summary}</p>
                {l.amenities.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {l.amenities.map((a) => <Badge key={a} variant="outline" className="font-normal">{a}</Badge>)}
                  </div>
                )}
                {l.source === "managed" && (
                  <Button asChild size="sm" className="mt-4"><Link to="/portal/housing/apply" search={{ accommodation: undefined }}>Apply for this residence</Link></Button>
                )}
                </div>
              </CardContent>
            </Card>
          ))}
          <p className="pt-2 text-xs text-muted-foreground">
            Suggested listings are research prompts, not verified listings. Always inspect a property and
            verify the landlord before paying a deposit.
          </p>
        </div>
      )}
    </div>
  );
}
