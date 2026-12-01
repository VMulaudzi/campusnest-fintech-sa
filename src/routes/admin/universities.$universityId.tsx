import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2, KeyRound, DoorOpen, ArrowLeft, School, Search, X } from "lucide-react";

export const Route = createFileRoute("/admin/universities/$universityId")({
  head: () => ({ meta: [{ title: "University detail — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: UniversityDetail,
  notFoundComponent: () => (
    <div className="p-6 text-sm text-muted-foreground">University not found.</div>
  ),
  errorComponent: ({ error, reset }) => {
    const router = useRouter();
    return (
      <div className="p-6">
        <p className="text-sm text-destructive">Failed to load university: {(error as Error).message}</p>
        <button
          className="mt-3 text-sm text-primary underline underline-offset-2"
          onClick={() => { reset(); router.invalidate(); }}
        >Retry</button>
      </div>
    );
  },
});

type Lease = {
  id: string;
  bed_label: string | null;
  lease_start: string | null;
  lease_end: string | null;
  monthly_rate: number | null;
  room_id: string;
  student: { first_name: string; last_name: string; student_number: string | null } | null;
};

type Building = {
  id: string;
  name: string;
  campusName: string;
  accreditationStatus: string | null;
  capacity: number;
  active: number;
  leases: Lease[];
};

function useUniversityDetail(universityId: string) {
  return useQuery({
    queryKey: ["university-detail", universityId],
    queryFn: async () => {
      const isNone = universityId === "__none__";

      const univ = isNone
        ? { id: "__none__", name: "Unassigned", short_code: null as string | null, province: null as string | null }
        : await supabase.from("universities").select("id,name,short_code,province").eq("id", universityId).maybeSingle().then((r) => {
            if (r.error) throw r.error;
            return r.data;
          });

      const campR = await supabase.from("campuses").select("id,name,university_id");
      if (campR.error) throw campR.error;
      const campuses = (campR.data ?? []).filter((c) => isNone ? true : c.university_id === universityId);
      const campusIds = campuses.map((c) => c.id);
      const campById = new Map(campuses.map((c) => [c.id, c]));

      // accommodations for these campuses (plus unassigned when isNone)
      let accQ = supabase.from("accommodations").select("id,name,campus_id,accreditation_status");
      if (!isNone && campusIds.length) accQ = accQ.in("campus_id", campusIds);
      if (isNone) {
        // for "Unassigned" we still want accommodations whose campus does not belong to any university
        // easiest: fetch all, filter after
      } else if (!campusIds.length) {
        return { univ, buildings: [] as Building[] };
      }
      const accR = await accQ;
      if (accR.error) throw accR.error;
      let accs = accR.data ?? [];
      if (isNone) {
        const allCampR = await supabase.from("campuses").select("id,university_id");
        if (allCampR.error) throw allCampR.error;
        const univByCamp = new Map((allCampR.data ?? []).map((c) => [c.id, c.university_id]));
        accs = accs.filter((a) => !a.campus_id || !univByCamp.get(a.campus_id));
      }
      const accIds = accs.map((a) => a.id);
      if (!accIds.length) return { univ, buildings: [] as Building[] };

      const roomR = await supabase.from("rooms").select("id,accommodation_id,capacity").in("accommodation_id", accIds);
      if (roomR.error) throw roomR.error;
      const roomToAcc = new Map<string, string>();
      const capByAcc = new Map<string, number>();
      const roomIds: string[] = [];
      for (const r of roomR.data ?? []) {
        roomToAcc.set(r.id, r.accommodation_id);
        capByAcc.set(r.accommodation_id, (capByAcc.get(r.accommodation_id) ?? 0) + (r.capacity ?? 0));
        roomIds.push(r.id);
      }

      const allocR = roomIds.length
        ? await supabase
            .from("allocations")
            .select("id,room_id,bed_label,lease_start,lease_end,monthly_rate,status,student:students(first_name,last_name,student_number)")
            .eq("status", "active")
            .in("room_id", roomIds)
        : { data: [], error: null as null | { message: string } };
      if (allocR.error) throw allocR.error;

      const leasesByAcc = new Map<string, Lease[]>();
      const activeByAcc = new Map<string, number>();
      for (const a of (allocR.data ?? []) as unknown as Lease[] & { room_id: string }[]) {
        const accId = roomToAcc.get(a.room_id);
        if (!accId) continue;
        activeByAcc.set(accId, (activeByAcc.get(accId) ?? 0) + 1);
        if (!leasesByAcc.has(accId)) leasesByAcc.set(accId, []);
        leasesByAcc.get(accId)!.push(a);
      }

      const buildings: Building[] = accs.map((a) => ({
        id: a.id,
        name: a.name,
        campusName: (a.campus_id && campById.get(a.campus_id)?.name) || "—",
        accreditationStatus: (a.accreditation_status as string) ?? null,
        capacity: capByAcc.get(a.id) ?? 0,
        active: activeByAcc.get(a.id) ?? 0,
        leases: leasesByAcc.get(a.id) ?? [],
      })).sort((a, b) => a.name.localeCompare(b.name));

      return { univ, buildings };
    },
  });
}

function UniversityDetail() {
  const { universityId } = Route.useParams();
  const { data, isLoading, error } = useUniversityDetail(universityId);

  const [q, setQ] = useState("");
  const [bedStatus, setBedStatus] = useState<"all" | "with_bed" | "no_bed">("all");
  const [leaseFilter, setLeaseFilter] = useState<"all" | "ending_30" | "open_ended" | "expired">("all");
  const [startFrom, setStartFrom] = useState("");
  const [startTo, setStartTo] = useState("");

  const activeFilterCount =
    (q.trim() ? 1 : 0) +
    (bedStatus !== "all" ? 1 : 0) +
    (leaseFilter !== "all" ? 1 : 0) +
    (startFrom ? 1 : 0) +
    (startTo ? 1 : 0);
  const filtersActive = activeFilterCount > 0;

  const buildingsFiltered = useMemo(() => {
    if (!data?.buildings) return [];
    const needle = q.trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    return data.buildings.map((b) => {
      const leases = b.leases.filter((l) => {
        if (needle) {
          const name = l.student ? `${l.student.first_name} ${l.student.last_name}`.toLowerCase() : "";
          const num = l.student?.student_number?.toLowerCase() ?? "";
          if (!name.includes(needle) && !num.includes(needle)) return false;
        }
        if (bedStatus === "with_bed" && !l.bed_label) return false;
        if (bedStatus === "no_bed" && l.bed_label) return false;
        if (leaseFilter === "open_ended" && l.lease_end) return false;
        if (leaseFilter === "ending_30") {
          if (!l.lease_end || l.lease_end < today || l.lease_end > in30) return false;
        }
        if (leaseFilter === "expired") {
          if (!l.lease_end || l.lease_end >= today) return false;
        }
        if (startFrom && (!l.lease_start || l.lease_start < startFrom)) return false;
        if (startTo && (!l.lease_start || l.lease_start > startTo)) return false;
        return true;
      });
      return { ...b, filteredLeases: leases };
    });
  }, [data?.buildings, q, bedStatus, leaseFilter, startFrom, startTo]);

  const visibleBuildings = filtersActive
    ? buildingsFiltered.filter((b) => b.filteredLeases.length > 0)
    : buildingsFiltered;
  const matchCount = buildingsFiltered.reduce((s, b) => s + b.filteredLeases.length, 0);

  const resetFilters = () => {
    setQ("");
    setBedStatus("all");
    setLeaseFilter("all");
    setStartFrom("");
    setStartTo("");
  };


  if (isLoading) {
    return (
      <div>
        <PageHeader title="University" description="Loading portfolio…" />
        <Card className="p-6"><Skeleton className="h-6 w-64" /><Skeleton className="mt-4 h-24 w-full" /></Card>
      </div>
    );
  }
  if (error) return <div className="p-6 text-sm text-destructive">Failed to load: {(error as Error).message}</div>;
  if (!data?.univ) return <div className="p-6 text-sm text-muted-foreground">University not found.</div>;

  const totalCap = data.buildings.reduce((s, b) => s + b.capacity, 0);
  const totalActive = data.buildings.reduce((s, b) => s + b.active, 0);
  const vacancy = Math.max(0, totalCap - totalActive);
  const occ = totalCap ? Math.round((totalActive / totalCap) * 100) : 0;

  return (
    <div>
      <Link to="/admin/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to dashboard
      </Link>
      <PageHeader
        title={data.univ.name}
        description={[data.univ.short_code, data.univ.province].filter(Boolean).join(" · ") || "Institution portfolio, buildings and active leases."}
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Buildings</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{data.buildings.length}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Capacity</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{totalCap}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Active leases</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{totalActive}</p>
        </Card>
        <Card className="p-4 shadow-soft">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Vacancy</p>
          <p className="mt-2 font-serif text-2xl font-semibold">{vacancy}</p>
          <Progress value={occ} className="mt-2 h-1.5" />
          <p className="mt-1 text-[11px] text-muted-foreground">{occ}% occupied</p>
        </Card>
      </div>

      <Card className="mt-6 shadow-soft">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Label htmlFor="lease-search" className="text-xs">Search leases</Label>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="lease-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Student name or number"
                  className="pl-8"
                />
              </div>
            </div>
            <div className="w-[170px]">
              <Label className="text-xs">Bed status</Label>
              <Select value={bedStatus} onValueChange={(v) => setBedStatus(v as typeof bedStatus)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All beds</SelectItem>
                  <SelectItem value="with_bed">Assigned bed</SelectItem>
                  <SelectItem value="no_bed">Unassigned</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-[190px]">
              <Label className="text-xs">Lease</Label>
              <Select value={leaseFilter} onValueChange={(v) => setLeaseFilter(v as typeof leaseFilter)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All active</SelectItem>
                  <SelectItem value="ending_30">Ending in 30 days</SelectItem>
                  <SelectItem value="open_ended">Open-ended</SelectItem>
                  <SelectItem value="expired">End date passed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-[160px]">
              <Label htmlFor="start-from" className="text-xs">Start from</Label>
              <Input id="start-from" type="date" className="mt-1" value={startFrom} onChange={(e) => setStartFrom(e.target.value)} />
            </div>
            <div className="w-[160px]">
              <Label htmlFor="start-to" className="text-xs">Start to</Label>
              <Input id="start-to" type="date" className="mt-1" value={startTo} onChange={(e) => setStartTo(e.target.value)} />
            </div>
            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="mb-[2px]">
                <X className="mr-1 h-3.5 w-3.5" /> Clear
              </Button>
            )}
          </div>
          {filtersActive && (
            <p className="mt-3 text-xs text-muted-foreground">
              {matchCount} lease{matchCount === 1 ? "" : "s"} match ·
              {" "}{visibleBuildings.length} of {data.buildings.length} building{data.buildings.length === 1 ? "" : "s"}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 space-y-4">
        {data.buildings.length === 0 && (
          <Card className="p-6 text-sm text-muted-foreground">
            <div className="flex items-center gap-2"><School className="h-4 w-4" /> No buildings linked to this institution yet.</div>
          </Card>
        )}
        {data.buildings.length > 0 && visibleBuildings.length === 0 && (
          <Card className="p-6 text-sm text-muted-foreground">
            No leases match the current filters. <button onClick={resetFilters} className="text-primary underline underline-offset-2">Clear filters</button>
          </Card>
        )}
        {visibleBuildings.map((b) => {
          const bOcc = b.capacity ? Math.round((b.active / b.capacity) * 100) : 0;
          const bVac = Math.max(0, b.capacity - b.active);
          const leasesToShow = filtersActive ? b.filteredLeases : b.leases;
          return (
            <Card key={b.id} className="shadow-soft">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
                    <Building2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/admin/accommodations/$accommodationId"
                        params={{ accommodationId: b.id }}
                        className="font-serif text-base font-semibold text-foreground hover:text-primary underline underline-offset-2"
                      >
                        {b.name}
                      </Link>
                      {b.accreditationStatus && (
                        <Badge variant={b.accreditationStatus === "accredited" ? "default" : "secondary"} className="text-[10px]">
                          {b.accreditationStatus.replace(/_/g, " ")}
                        </Badge>
                      )}
                      {filtersActive && (
                        <Badge variant="outline" className="text-[10px]">
                          {b.filteredLeases.length} of {b.leases.length} shown
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{b.campusName}</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><KeyRound className="h-3.5 w-3.5" /> {b.active} active</span>
                    <span className="flex items-center gap-1"><DoorOpen className="h-3.5 w-3.5" /> {bVac} vacant</span>
                    <span className="font-medium text-foreground">{bOcc}%</span>
                  </div>
                </div>

                {leasesToShow.length > 0 ? (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Student</th>
                          <th className="py-2 pr-3 font-medium">Student #</th>
                          <th className="py-2 pr-3 font-medium">Bed</th>
                          <th className="py-2 pr-3 font-medium">Lease</th>
                          <th className="py-2 pr-3 font-medium text-right">Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {leasesToShow.map((l) => (
                          <tr key={l.id}>
                            <td className="py-2 pr-3">
                              {l.student ? `${l.student.first_name} ${l.student.last_name}` : "—"}
                            </td>
                            <td className="py-2 pr-3 text-muted-foreground">{l.student?.student_number ?? "—"}</td>
                            <td className="py-2 pr-3 text-muted-foreground">{l.bed_label ?? "—"}</td>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {l.lease_start ?? "—"}{l.lease_end ? ` → ${l.lease_end}` : ""}
                            </td>
                            <td className="py-2 pr-3 text-right">
                              {l.monthly_rate != null ? "R " + Number(l.monthly_rate).toLocaleString("en-ZA") : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-muted-foreground">
                    {filtersActive ? "No leases in this building match the filters." : "No active leases in this building."}
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
