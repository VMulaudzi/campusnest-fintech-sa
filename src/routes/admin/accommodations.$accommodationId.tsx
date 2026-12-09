import { ResidenceLocationCard } from "@/components/residence-location-card";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { AccommodationPhotosManager } from "@/components/accommodation-photos-manager";
import { LinkProviderDialog } from "@/components/link-provider-dialog";

import { useMyBuildings } from "@/lib/my-buildings";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Building2,
  ArrowLeft,
  KeyRound,
  DoorOpen,
  Wifi,
  Zap,
  BookOpen,
  ShieldCheck,
  UtensilsCrossed,
  Bus,
  Flame,
  HeartPulse,
  MapPin,
  ImageIcon,
  HelpCircle,
} from "lucide-react";

type BuildingDetailSearch = { tab?: "overview" | "photos" };

export const Route = createFileRoute("/admin/accommodations/$accommodationId")({
  validateSearch: (search: Record<string, unknown>): BuildingDetailSearch => ({
    tab: search["tab"] === "photos" ? "photos" : undefined,
  }),
  head: () => ({
    meta: [{ title: "Building detail — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: BuildingDetail,
  notFoundComponent: () => (
    <div className="p-6 text-sm text-muted-foreground">Building not found.</div>
  ),
  errorComponent: function ErrorComponent({ error, reset }) {
    const router = useRouter();
    return (
      <div className="p-6">
        <p className="text-sm text-destructive">Failed to load: {(error as Error).message}</p>
        <button
          className="mt-3 text-sm text-primary underline underline-offset-2"
          onClick={() => {
            reset();
            router.invalidate();
          }}
        >
          Retry
        </button>
      </div>
    );
  },
});

type Room = {
  id: string;
  room_number: string;
  room_type: string | null;
  capacity: number;
  monthly_rate: number | null;
  is_available: boolean;
};
type Lease = {
  id: string;
  bed_label: string | null;
  lease_start: string | null;
  lease_end: string | null;
  monthly_rate: number | null;
  room_id: string;
  student: {
    first_name: string;
    last_name: string;
    student_number: string | null;
    phone: string | null;
  } | null;
};

function useBuilding(accommodationId: string) {
  return useQuery({
    queryKey: ["building-detail", accommodationId],
    queryFn: async () => {
      const accR = await supabase
        .from("accommodations")
        .select("*")
        .eq("id", accommodationId)
        .maybeSingle();
      if (accR.error) throw accR.error;
      if (!accR.data) return null;
      const acc = accR.data;

      const campR = acc.campus_id
        ? await supabase
            .from("campuses")
            .select("id,name,university_id")
            .eq("id", acc.campus_id)
            .maybeSingle()
        : { data: null, error: null };
      if (campR.error) throw campR.error;
      const camp = campR.data;

      const univR = camp?.university_id
        ? await supabase
            .from("universities")
            .select("id,name")
            .eq("id", camp.university_id)
            .maybeSingle()
        : { data: null, error: null };
      if (univR.error) throw univR.error;

      const roomR = await supabase
        .from("rooms")
        .select("id,room_number,room_type,capacity,monthly_rate,is_available")
        .eq("accommodation_id", accommodationId);
      if (roomR.error) throw roomR.error;
      const rooms = (roomR.data ?? []) as Room[];
      const roomById = new Map(rooms.map((r) => [r.id, r]));

      const roomIds = rooms.map((r) => r.id);
      const allocR = roomIds.length
        ? await supabase
            .from("allocations")
            .select(
              "id,room_id,bed_label,lease_start,lease_end,monthly_rate,status,student:students(first_name,last_name,student_number,phone)",
            )
            .eq("status", "active")
            .in("room_id", roomIds)
        : { data: [], error: null as null | { message: string } };
      if (allocR.error) throw allocR.error;
      const leases = (allocR.data ?? []) as unknown as Lease[];

      return { acc, camp, univ: univR.data, rooms, roomById, leases };
    },
  });
}

const zar = (n: number | null | undefined) =>
  n == null ? "—" : "R " + Number(n).toLocaleString("en-ZA", { maximumFractionDigits: 0 });

function BuildingDetail() {
  const { accommodationId } = Route.useParams();
  const { tab: requestedTab } = Route.useSearch();
  const { data, isLoading, error } = useBuilding(accommodationId);
  const myBuildings = useMyBuildings();

  // Who may manage photos for THIS building?
  //  - admin   : portfolio roles (super admin / manager / campus admin)
  //  - provider: this account OWNS the residence (owner_user_id) — storage RLS and
  //              the accommodations UPDATE policy both key off ownership, so a
  //              residence matched only by contact email is read-only.
  //  - none    : read-only viewer
  const uid = myBuildings.data?.diagnostics.userId ?? null;
  const isAdmin = !!myBuildings.data?.seesAll;
  const linked = myBuildings.data?.buildings.find((b) => b.id === accommodationId);
  const isOwnerProvider = !isAdmin && !!uid && !!linked && linked.owner_user_id === uid;
  // Linked by contact email only: visible in the portal, but writes are denied.
  const isEmailMatchedProvider = !isAdmin && !!linked && !isOwnerProvider;
  const photoAccess: "admin" | "provider" | "none" = isAdmin
    ? "admin"
    : isOwnerProvider
      ? "provider"
      : "none";
  const canManagePhotos = photoAccess !== "none";

  // Header shortcut: jump straight to the Photos tab and open the file picker.
  const [tab, setTab] = useState(requestedTab ?? "overview");
  const photosRef = useRef<HTMLDivElement>(null);
  const goToPhotos = () => {
    setTab("photos");
    requestAnimationFrame(() => {
      photosRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Building" description="Loading…" />
        <Card className="p-6">
          <Skeleton className="h-24 w-full" />
        </Card>
      </div>
    );
  }
  if (error)
    return (
      <div className="p-6 text-sm text-destructive">Failed to load: {(error as Error).message}</div>
    );
  if (!data) return <div className="p-6 text-sm text-muted-foreground">Building not found.</div>;

  const { acc, camp, univ, rooms, roomById, leases } = data;
  const capacity = rooms.reduce((s, r) => s + (r.capacity ?? 0), 0);
  const active = leases.length;
  const vacancy = Math.max(0, capacity - active);
  const occ = capacity ? Math.round((active / capacity) * 100) : 0;

  const facilities: Array<{
    key: string;
    label: string;
    on: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: "wifi", label: "Wi-Fi", on: !!acc.has_wifi, icon: Wifi },
    { key: "power", label: "Backup power", on: !!acc.has_backup_power, icon: Zap },
    { key: "study", label: "Study areas", on: !!acc.has_study_areas, icon: BookOpen },
    { key: "sec", label: "24/7 security", on: !!acc.has_security_24_7, icon: ShieldCheck },
    { key: "meals", label: "Daily meals", on: !!acc.has_daily_meals, icon: UtensilsCrossed },
    { key: "transport", label: "Transport service", on: !!acc.has_transport_service, icon: Bus },
    { key: "fire", label: "Fire safety cert", on: !!acc.has_fire_safety_cert, icon: Flame },
    {
      key: "health",
      label: "Health & safety cert",
      on: !!acc.has_health_safety_cert,
      icon: HeartPulse,
    },
    { key: "zoning", label: "Zoning cert", on: !!acc.has_zoning_cert, icon: MapPin },
  ];

  const backTo = univ?.id
    ? {
        to: "/admin/universities/$universityId" as const,
        params: { universityId: univ.id },
        label: `Back to ${univ.name}`,
      }
    : { to: "/admin/dashboard" as const, params: {}, label: "Back to dashboard" };

  return (
    <div>
      <Link
        {...backTo}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {backTo.label}
      </Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <PageHeader
          title={acc.name}
          description={
            [camp?.name, acc.address].filter(Boolean).join(" · ") ||
            "Building overview, rooms and active leases."
          }
        />
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {isAdmin && (
            <LinkProviderDialog
              accommodationId={accommodationId}
              accommodationName={acc.name}
              ownerUserId={(acc.owner_user_id as string | null) ?? null}
            />
          )}
          {canManagePhotos && (
            <Button onClick={goToPhotos} className="shrink-0 self-start gap-2">
              <ImageIcon className="h-4 w-4" /> Upload photos
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {acc.accreditation_status && (
          <Badge variant={acc.accreditation_status === "accredited" ? "default" : "secondary"}>
            {String(acc.accreditation_status).replace(/_/g, " ")}
          </Badge>
        )}
        {acc.nsfas_reg_number && <Badge variant="outline">NSFAS {acc.nsfas_reg_number}</Badge>}
        {acc.accreditation_expires_on && (
          <Badge variant="outline">Accreditation expires {acc.accreditation_expires_on}</Badge>
        )}
        {acc.distance_from_campus_km != null && (
          <Badge variant="outline">{Number(acc.distance_from_campus_km)} km from campus</Badge>
        )}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-4">
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Rooms</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{rooms.length}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Capacity (beds)</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{capacity}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Active leases</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{active}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Vacancy</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{vacancy}</p>
          <Progress value={occ} className="mt-2 h-1.5" />
          <p className="mt-1 text-[11px] text-muted-foreground">{occ}% occupied</p>
        </Card>
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value === "photos" ? "photos" : "overview")}
        className="mt-6"
        ref={photosRef}
      >
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          {(canManagePhotos || isEmailMatchedProvider) && (
            <TabsTrigger value="photos">
              <ImageIcon className="mr-1 h-3.5 w-3.5" /> Photos
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <ResidenceLocationCard accommodationId={acc.id} />
          <Card className="shadow-soft">
            <CardContent className="p-5">
              <p className="font-serif text-base font-semibold">Accredited facilities</p>
              <p className="text-xs text-muted-foreground">
                Amenities and compliance certificates recorded on this building.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {facilities.map((f) => (
                  <div
                    key={f.key}
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                      f.on
                        ? "border-primary/30 bg-primary/5 text-foreground"
                        : "border-border/60 bg-muted/30 text-muted-foreground"
                    }`}
                  >
                    <f.icon className={`h-4 w-4 ${f.on ? "text-primary" : ""}`} />
                    <span className="flex-1">{f.label}</span>
                    <span className="text-[11px] uppercase tracking-wider">
                      {f.on ? "Yes" : "No"}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-soft">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-serif text-base font-semibold">Room capacity</p>
                  <p className="text-xs text-muted-foreground">
                    Beds per room and current occupancy.
                  </p>
                </div>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" /> {rooms.length} rooms
                </span>
              </div>
              {rooms.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  No rooms recorded for this building.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Room</th>
                        <th className="py-2 pr-3 font-medium">Type</th>
                        <th className="py-2 pr-3 font-medium text-right">Capacity</th>
                        <th className="py-2 pr-3 font-medium text-right">Active</th>
                        <th className="py-2 pr-3 font-medium text-right">Vacant</th>
                        <th className="py-2 pr-3 font-medium text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {rooms
                        .sort((a, b) =>
                          a.room_number.localeCompare(b.room_number, undefined, { numeric: true }),
                        )
                        .map((r) => {
                          const rActive = leases.filter((l) => l.room_id === r.id).length;
                          const rVac = Math.max(0, r.capacity - rActive);
                          return (
                            <tr key={r.id}>
                              <td className="py-2 pr-3 font-medium">
                                <Link
                                  to="/admin/rooms/$roomId"
                                  params={{ roomId: r.id }}
                                  className="text-foreground hover:text-primary underline underline-offset-2"
                                >
                                  {r.room_number}
                                </Link>
                              </td>
                              <td className="py-2 pr-3 text-muted-foreground">
                                {r.room_type ?? "—"}
                              </td>
                              <td className="py-2 pr-3 text-right">{r.capacity}</td>
                              <td className="py-2 pr-3 text-right">{rActive}</td>
                              <td className="py-2 pr-3 text-right text-muted-foreground">{rVac}</td>
                              <td className="py-2 pr-3 text-right">{zar(r.monthly_rate)}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-soft">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-serif text-base font-semibold">Active leases</p>
                  <p className="text-xs text-muted-foreground">
                    All students currently housed in this building.
                  </p>
                </div>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <KeyRound className="h-3.5 w-3.5" /> {leases.length} leases ·{" "}
                  <DoorOpen className="h-3.5 w-3.5" /> {vacancy} vacant
                </span>
              </div>
              {leases.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  No active leases in this building.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Student</th>
                        <th className="py-2 pr-3 font-medium">Student #</th>
                        <th className="py-2 pr-3 font-medium">Phone</th>
                        <th className="py-2 pr-3 font-medium">Room · Bed</th>
                        <th className="py-2 pr-3 font-medium">Lease</th>
                        <th className="py-2 pr-3 font-medium text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {leases.map((l) => {
                        const room = roomById.get(l.room_id);
                        return (
                          <tr key={l.id}>
                            <td className="py-2 pr-3">
                              {l.student ? `${l.student.first_name} ${l.student.last_name}` : "—"}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {l.student?.student_number ?? "—"}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {l.student?.phone ?? "—"}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {room ? (
                                <Link
                                  to="/admin/rooms/$roomId"
                                  params={{ roomId: room.id }}
                                  className="hover:text-primary underline underline-offset-2"
                                >
                                  {room.room_number}
                                </Link>
                              ) : (
                                "—"
                              )}
                              {l.bed_label ? ` · ${l.bed_label}` : ""}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {l.lease_start ?? "—"}
                              {l.lease_end ? ` → ${l.lease_end}` : ""}
                            </td>
                            <td className="py-2 pr-3 text-right">{zar(l.monthly_rate)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {acc.notes && (
            <Card className="shadow-soft">
              <CardContent className="p-5">
                <p className="font-serif text-base font-semibold">Notes</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                  {acc.notes}
                </p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {canManagePhotos && (
          <TabsContent value="photos" className="space-y-5">
            <Alert className="border-primary/20 bg-primary/5">
              <HelpCircle className="h-4 w-4 text-primary" />
              <AlertTitle>
                {photoAccess === "admin" ? "Admin photo management" : "Provider photo management"}
              </AlertTitle>
              <AlertDescription className="text-sm text-muted-foreground">
                {photoAccess === "admin" ? (
                  <p className="mt-1">
                    You have portfolio access, so you can upload and remove photos for every
                    building. Providers only see this tab for residences linked to their account
                    (Admin →{" "}
                    <Link
                      to="/admin/provider-links"
                      className="text-primary underline underline-offset-2"
                    >
                      Provider Links
                    </Link>
                    ).
                  </p>
                ) : (
                  <p className="mt-1">
                    This residence is linked to your provider account, so you can upload and remove
                    its photos here. You can also manage them from the{" "}
                    <Link
                      to="/admin/provider-dashboard"
                      className="text-primary underline underline-offset-2"
                    >
                      Residence Dashboard
                    </Link>{" "}
                    → Photos tab.
                  </p>
                )}
                <p className="mt-2 text-xs">
                  Accepted formats: JPG, PNG, WEBP. Uploaded images appear on the public residence
                  listing page.
                </p>
              </AlertDescription>
            </Alert>
            <AccommodationPhotosManager
              accommodationId={acc.id}
              photos={(acc.photos ?? []) as string[]}
            />
          </TabsContent>
        )}

        {isEmailMatchedProvider && (
          <TabsContent value="photos" className="space-y-5">
            <Alert className="border-primary/20 bg-primary/5">
              <HelpCircle className="h-4 w-4 text-primary" />
              <AlertTitle>Photos are read-only for this residence</AlertTitle>
              <AlertDescription className="text-sm text-muted-foreground">
                <p className="mt-1">
                  This building is showing in your portal because its contact email matches your
                  account, but ownership is not yet assigned to you — so uploads would be rejected.
                  Ask an admin to link it to your account under{" "}
                  <Link
                    to="/admin/provider-links"
                    className="text-primary underline underline-offset-2"
                  >
                    Provider Links
                  </Link>
                  , then the upload controls appear here automatically.
                </p>
              </AlertDescription>
            </Alert>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
