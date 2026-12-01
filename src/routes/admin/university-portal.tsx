import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { useCan } from "@/lib/rbac";
import { Checkbox } from "@/components/ui/checkbox";
import { DEPARTMENTS, DEPARTMENT_DESCRIPTIONS, DEPARTMENT_LABELS, visiblePortalTabs, firstPortalTab, grantableDepartments, type Department } from "@/lib/university-departments";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UniversityFundingTab } from "@/components/university-funding-tab";
import { ApplicationsUpload, FundedListUpload, FundedResidenceReport } from "@/components/university-bulk-tools";
import { UniversityAccreditationApprovals } from "@/components/university-accreditation-approvals";
import { AccreditationTrendsReport } from "@/components/accreditation-trends";
import { ResidenceIssuesInsights } from "@/components/residence-issues-insights";
import { ResidenceRepairsDashboard } from "@/components/residence-repairs-dashboard";
import { CampusMaintenance } from "@/components/campus-maintenance";
import { HousingCommandCentre } from "@/components/housing-command-centre";
import { AccreditationBreakdown } from "@/components/accreditation-breakdown";
import { AccreditationOutcomesReport } from "@/components/accreditation-outcomes-report";
import { AccreditationChecklistManager } from "@/components/accreditation-checklist-manager";
import { AccommodationGallery, LeasesTab, OpportunitiesTab } from "@/components/university-portal-extras";
import { OwnershipFilterBar } from "@/components/ownership-filter-bar";
import { OwnershipBadge } from "@/components/ownership-badge";
import { OWNERSHIP_LABEL, asOwnership, filterByOwnership, landlordLabel, type Ownership, type OwnershipFilter } from "@/lib/accommodation-ownership";
import { Link } from "@tanstack/react-router";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, Building2, Check, Clock, FileText, KeyRound, Plus, RefreshCw, UserPlus, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import {
  createUniversityAccount,
  listUniversityAccounts,
  sendUniversityAccountReset,
} from "@/lib/university-accounts.functions";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { UniversityAlumniTab } from "@/components/university-alumni-tab";
import { AlumniSnapshotCard } from "@/components/alumni-snapshot-card";

export const Route = createFileRoute("/admin/university-portal")({
  head: () => ({
    meta: [
      { title: "University portal — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Bursary and student services teams add residences on their own campuses, review student housing applications and monitor housing standards.",
      },
      { property: "og:title", content: "University services and repairs — Grow-Link" },
      { property: "og:description", content: "Department-scoped Student Housing, campus repairs, funding and student services." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="university_portal">
      <Page />
    </RequireModule>
  ),
});

type University = {
  id: string;
  name: string;
  short_code: string | null;
  campus_count?: number;
};

type Campus = { id: string; name: string; university_id: string | null };

type Residence = {
  id: string;
  name: string;
  address: string | null;
  campus_id: string | null;
  total_rooms: number | null;
  accreditation_status: string;
  campuses: { name: string } | null;
  ownership: Ownership;
  landlord_name: string | null;
};

type Application = {
  id: string;
  status: string;
  academic_year: number | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  applicant_full_name: string | null;
  preferred_room_type: string | null;
  screening_notes: string | null;
  notes: string | null;
  funding_type: string | null;
  funder_name: string | null;
  student_id: string | null;
  student_name: string | null;
  student_number: string | null;
  student_email: string | null;
  campus_name: string | null;
  residence_name: string | null;
  document_count: number | null;
};

type AppDocument = {
  id: string;
  doc_type: string;
  title: string | null;
  storage_path: string;
  created_at: string;
};

const PENDING_STATUSES = ["submitted", "under_review", "waitlisted"];

type PortalMetrics = {
  university_id: string;
  campus_count: number;
  residence_count: number;
  application_count: number;
  pending_count: number;
  rent_payment_count: number;
  rent_paid_amount: number;
};

function HealthCheck({
  loading,
  issues,
  hasAnyData,
  onPickPopulated,
  suggestedName,
}: {
  loading: boolean;
  issues: { title: string; detail: string }[];
  hasAnyData: boolean;
  onPickPopulated?: () => void;
  suggestedName: string | null;
}) {
  if (loading) return <Skeleton className="h-16 w-full" />;
  if (hasAnyData) return null;
  return (
    <div className="space-y-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4 text-warning-ink" />
        Nothing to show for this institution yet
      </div>
      <ul className="space-y-2">
        {issues.map((i) => (
          <li key={i.title}>
            <span className="font-medium">{i.title}.</span>{" "}
            <span className="text-muted-foreground">{i.detail}</span>
          </li>
        ))}
      </ul>
      {onPickPopulated && suggestedName && (
        <Button size="sm" variant="outline" onClick={onPickPopulated}>
          Switch to {suggestedName}
        </Button>
      )}
    </div>
  );
}


const fmtDate = (v: string | null) =>
  v ? new Date(v).toLocaleDateString("en-ZA", { dateStyle: "medium" }) : "—";

const statusTone: Record<string, string> = {
  submitted: "bg-warning/15 text-warning-ink",
  under_review: "bg-warning/15 text-warning-ink",
  approved: "bg-success/15 text-success-ink",
  room_allocated: "bg-success text-success-foreground",
  rejected: "bg-destructive/15 text-destructive",
  waitlisted: "bg-muted text-muted-foreground",
  withdrawn: "bg-muted text-muted-foreground",
};

function Page() {
  const qc = useQueryClient();
  const [universityId, setUniversityId] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [selected, setSelected] = useState<Application | null>(null);
  const { departments, isLoading: accessLoading } = useCan();
  const portalTabs = visiblePortalTabs(departments);
  const showsHousing = !departments || departments.includes("housing");
  const [tab, setTab] = useState("overview");
  // Each department opens on its own first screen and never sees other departments' tabs.
  useEffect(() => {
    if (accessLoading) return;
    if (!portalTabs.some((t) => t.value === tab)) setTab(firstPortalTab(departments));
  }, [accessLoading, departments, portalTabs, tab]);
  const openTab = (t: string) => {
    setTab(t);
    requestAnimationFrame(() => document.getElementById("portal-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };


  const universities = useQuery({
    queryKey: ["up-universities"],
    queryFn: async (): Promise<University[]> => {
      const [{ data, error }, campusRes] = await Promise.all([
        supabase
          .from("universities")
          .select("id, name, short_code")
          .order("name"),
        supabase.from("campuses").select("university_id"),
      ]);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const c of campusRes.data ?? []) {
        const uid = (c as { university_id: string | null }).university_id;
        if (uid) counts.set(uid, (counts.get(uid) ?? 0) + 1);
      }
      const rows = (data ?? []).map((u) => ({
        ...u,
        campus_count: counts.get(u.id) ?? 0,
      })) as University[];
      // Institution staff only ever work inside the institution they are assigned to.
      const { data: scoped } = await supabase.rpc("staff_university_id" as never);
      const scopedId = typeof scoped === "string" ? scoped : null;
      if (scopedId) return rows.filter((u) => u.id === scopedId);
      // Institutions with campuses first — otherwise the page opens on an empty one.
      return rows.sort(
        (a, b) =>
          (b.campus_count ?? 0) - (a.campus_count ?? 0) || a.name.localeCompare(b.name),
      );
    },
  });

  const metrics = useQuery({
    queryKey: ["up-metrics"],
    queryFn: async (): Promise<PortalMetrics[]> => {
      const { data, error } = await supabase.rpc("university_portal_metrics" as never);
      if (error) throw error;
      return (data ?? []) as unknown as PortalMetrics[];
    },
  });


  useEffect(() => {
    if (!universityId && universities.data?.length) {
      const first =
        universities.data.find((u) => (u.campus_count ?? 0) > 0) ?? universities.data[0]!;
      setUniversityId(first.id);
    }
  }, [universities.data, universityId]);

  const university = (universities.data ?? []).find((u) => u.id === universityId) ?? null;

  const campuses = useQuery({
    queryKey: ["up-campuses", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<Campus[]> => {
      const { data, error } = await supabase
        .from("campuses")
        .select("id, name, university_id")
        .eq("university_id", universityId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Campus[];
    },
  });

  const campusIds = useMemo(() => (campuses.data ?? []).map((c) => c.id), [campuses.data]);

  // Residences on the university's campuses OR directly linked to the
  // university ("serves these universities"). The overview RPC already unions both.
  // Read straight from the scoped overview so row-level rules on accommodations
  // can't hide directly-linked buildings, and the key doesn't change once
  // campuses load (which made the list flash then vanish).
  const residences = useQuery({
    queryKey: ["up-residences", universityId],
    enabled: !!universityId,
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<Residence[]> => {
      const { data: ov, error: ovErr } = await supabase.rpc("university_accommodation_overview" as never, {
        _university_id: universityId,
      } as never);
      if (ovErr) throw ovErr;
      const rows = (ov ?? []) as {
        accommodation_id: string;
        name: string;
        address: string | null;
        campus_name: string | null;
        accreditation_status: string | null;
        beds: number | null;
        ownership: string | null;
        landlord_name: string | null;
      }[];
      const seen = new Set<string>();
      return rows
        .filter((r) => (seen.has(r.accommodation_id) ? false : (seen.add(r.accommodation_id), true)))
        .map((r) => ({
          id: r.accommodation_id,
          name: r.name,
          address: r.address,
          campus_id: null,
          total_rooms: r.beds ?? 0,
          accreditation_status: r.accreditation_status ?? "pending",
          campuses: r.campus_name ? { name: r.campus_name } : null,
          ownership: asOwnership(r.ownership),
          landlord_name: r.landlord_name,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  // Student Housing manages private and university-owned residences in one place; every housing tab follows this filter.
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>("all");
  const scopedResidences = useMemo(() => filterByOwnership(residences.data ?? [], ownershipFilter), [residences.data, ownershipFilter]);
  const scopedIds = useMemo(() => scopedResidences.map((r) => r.id), [scopedResidences]);

  const applications = useQuery({
    queryKey: ["up-applications", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<Application[]> => {
      const { data, error } = await supabase.rpc("university_applications" as never, {
        _university_id: universityId,
      } as never);
      if (error) throw error;
      return (data ?? []) as unknown as Application[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({
      id,
      status,
      notes,
    }: {
      id: string;
      status: "under_review" | "waitlisted" | "approved" | "rejected";
      notes?: string;
    }) => {
      const { error } = await supabase.rpc("university_decide_application" as never, {
        _application_id: id,
        _status: status,
        _notes: notes?.trim() || null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Application updated.");
      setSelected(null);
      void qc.invalidateQueries({ queryKey: ["up-applications"] });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not update the application."),
  });

  const scopedNames = useMemo(() => new Set(scopedResidences.map((r) => r.name)), [scopedResidences]);
  const all = (applications.data ?? []).filter((a) => ownershipFilter === "all" || (a.residence_name != null && scopedNames.has(a.residence_name)));
  const pending = all.filter((a) => PENDING_STATUSES.includes(a.status));
  const visible = statusFilter === "pending" ? pending : statusFilter === "all" ? all : all.filter((a) => a.status === statusFilter);
  const metricsById = useMemo(() => {
    const m = new Map<string, PortalMetrics>();
    for (const row of metrics.data ?? []) m.set(row.university_id, row);
    return m;
  }, [metrics.data]);

  const suggested = useMemo(() => {
    const populated = (universities.data ?? []).find((u) => {
      const m = metricsById.get(u.id);
      return m && (m.residence_count > 0 || m.application_count > 0);
    });
    return populated && populated.id !== universityId ? populated : null;
  }, [universities.data, metricsById, universityId]);

  const healthLoading =
    metrics.isLoading || campuses.isFetching || residences.isFetching || applications.isFetching;

  const healthIssues = useMemo(() => {
    const list: { title: string; detail: string }[] = [];
    if (!universityId) return list;
    if ((campuses.data ?? []).length === 0) {
      list.push({
        title: "No campuses captured",
        detail:
          "Residences and applications are linked to campuses, so nothing can appear until this institution has at least one campus.",
      });
    } else if ((residences.data ?? []).length === 0) {
      list.push({
        title: "No residences on these campuses",
        detail:
          "Add a residence under the Residences tab, or link an existing residence to one of this institution's campuses.",
      });
    }
    if (campuses.isError || residences.isError || applications.isError || metrics.isError) {
      list.push({
        title: "Some data could not be loaded",
        detail:
          "Your account may not have access to this institution. Try Refresh data, or pick an institution you manage.",
      });
    }
    return list;
  }, [
    universityId,
    campuses.data,
    campuses.isError,
    residences.data,
    residences.isError,
    all.length,
    applications.isError,
    metrics.isError,
  ]);

  const hasAnyData = healthIssues.length === 0;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshAll = async () => {
    setIsRefreshing(true);
    try {
      await qc.invalidateQueries({
        predicate: (q) => String(q.queryKey[0] ?? "").startsWith("up-"),
      });
      toast.success("Portal data refreshed.");
    } finally {
      setIsRefreshing(false);
    }
  };


  return (
    <div className="space-y-6">
      <PageHeader
        title={departments && departments.length === 1 ? `University portal · ${DEPARTMENT_LABELS[departments[0]!]}` : "University portal"}
        description={
          !departments || departments.includes("housing")
            ? "Monitor every residence, enforce housing standards and decide with evidence — accreditation, student issues, Wi-Fi and placements in one place."
            : departments.includes("finance")
              ? "Funding, funded lists and payments for your institution."
              : departments.includes("facilities")
                ? "Maintenance, inspections and teams for your institution's own buildings — offices, lecture halls, libraries, laboratories, grounds and staff accommodation."
                : "Opportunities, Nexus and alumni for your students and graduates."
        }
      />

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-base">Institution</CardTitle>
            <CardDescription>
              Everything below is scoped to this institution's campuses.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={refreshAll}
            disabled={isRefreshing}
            aria-label="Refresh portal data"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Refreshing…" : "Refresh data"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {universities.isLoading ? (
            <Skeleton className="h-10 w-full max-w-sm" />
          ) : (
            <Select value={universityId} onValueChange={setUniversityId}>
              <SelectTrigger className="max-w-lg" aria-label="Select institution">
                <SelectValue placeholder="Choose an institution" />
              </SelectTrigger>
              <SelectContent>
                {(universities.data ?? []).map((u) => {
                  const m = metricsById.get(u.id);
                  const summary = m && !showsHousing
                    ? `${m.campus_count} campuses`
                    : m
                    ? `${m.campus_count} campuses · ${m.residence_count} residences · ${m.application_count} applications · ${m.rent_payment_count} rent payments`
                    : "no data yet";
                  return (
                    <SelectItem key={u.id} value={u.id}>
                      <span className="font-medium">
                        {u.name}
                        {u.short_code ? ` (${u.short_code})` : ""}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground">{summary}</span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}

          {showsHousing && <HealthCheck
            loading={healthLoading}
            issues={healthIssues}
            hasAnyData={hasAnyData}
            onPickPopulated={
              suggested ? () => setUniversityId(suggested.id) : undefined
            }
            suggestedName={suggested?.name ?? null}
          />}
        </CardContent>
      </Card>



      {showsHousing && (residences.data ?? []).length > 0 && (
        <OwnershipFilterBar value={ownershipFilter} onChange={setOwnershipFilter} rows={residences.data ?? []} />
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList id="portal-tabs" className="h-auto w-full max-w-full scroll-mt-4 flex-nowrap justify-start overflow-x-auto sm:flex-wrap">
          {portalTabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4">
          {universityId ? (
            <HousingCommandCentre
              universityId={universityId}
              universityName={university?.short_code ?? university?.name ?? null}
              residences={(residences.data ?? []).map((r) => ({ id: r.id, name: r.name, ownership: r.ownership }))}
              ownershipFilter={ownershipFilter}
              onOpenTab={openTab}
            />
          ) : null}
          <OverviewTab
            residences={scopedResidences}
            residencesLoading={residences.isLoading}
            applications={all}
            applicationsLoading={applications.isLoading}
            pending={pending}
          />
          {universityId ? <AlumniSnapshotCard universityId={universityId} /> : null}
        </TabsContent>


        <TabsContent value="residences" className="mt-4 space-y-4">
          {universityId ? <AccommodationGallery universityId={universityId} ownershipFilter={ownershipFilter} /> : null}
          <NewResidenceCard
            universityId={universityId}
            universityShort={university?.short_code ?? null}
            campuses={campuses.data ?? []}
            onCreated={() => qc.invalidateQueries({ queryKey: ["up-residences"] })}
          />
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Residences linked to your university</CardTitle>
            </CardHeader>
            <CardContent>
              {residences.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : scopedResidences.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {(residences.data ?? []).length === 0 ? "No residences captured for this institution yet." : `No ${OWNERSHIP_LABEL[ownershipFilter === "all" ? "private" : ownershipFilter].toLowerCase()} residences yet.`}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Residence</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Landlord</TableHead>
                        <TableHead>Campus</TableHead>
                        <TableHead>Address</TableHead>
                        <TableHead className="text-right">Rooms</TableHead>
                        <TableHead>Accreditation</TableHead>
                        <TableHead className="text-right">Manage</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scopedResidences.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell><OwnershipBadge ownership={r.ownership} /></TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{landlordLabel(r, university?.short_code ?? university?.name)}</TableCell>
                          <TableCell>{r.campuses?.name ?? "—"}</TableCell>
                          <TableCell className="max-w-[18rem] truncate">{r.address ?? "—"}</TableCell>
                          <TableCell className="text-right">{r.total_rooms ?? 0}</TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="capitalize">
                              {r.accreditation_status.replaceAll("_", " ")}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <OwnershipActions
                              residence={r}
                              universityId={universityId}
                              onChanged={() => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("up-") })}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="applications" className="mt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Student housing applications</CardTitle>
              <CardDescription>
                Open an application to read the student's details, check their documents and record a decision.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: "pending", label: `Awaiting a decision (${pending.length})` },
                  { key: "approved", label: `Approved (${all.filter((a) => a.status === "approved").length})` },
                  { key: "rejected", label: `Declined (${all.filter((a) => a.status === "rejected").length})` },
                  { key: "all", label: `All (${all.length})` },
                ].map((f) => (
                  <Button
                    key={f.key}
                    size="sm"
                    variant={statusFilter === f.key ? "default" : "outline"}
                    onClick={() => setStatusFilter(f.key)}
                  >
                    {f.label}
                  </Button>
                ))}
              </div>

              {applications.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : applications.error ? (
                <p className="py-6 text-center text-sm text-destructive">
                  {(applications.error as Error).message}
                </p>
              ) : visible.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No applications to show here yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Student number</TableHead>
                        <TableHead>Residence</TableHead>
                        <TableHead>Year</TableHead>
                        <TableHead>Submitted</TableHead>
                        <TableHead>Documents</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Review</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map((a) => {
                        const name = a.applicant_full_name || a.student_name || "—";
                        return (
                          <TableRow key={a.id}>
                            <TableCell className="font-medium">{name}</TableCell>
                            <TableCell>{a.student_number ?? "—"}</TableCell>
                            <TableCell className="max-w-[14rem] truncate">{a.residence_name ?? "—"}</TableCell>
                            <TableCell>{a.academic_year ?? "—"}</TableCell>
                            <TableCell>{fmtDate(a.submitted_at)}</TableCell>
                            <TableCell>
                              <Badge variant="secondary">
                                <FileText className="mr-1 h-3 w-3" aria-hidden />
                                {a.document_count ?? 0}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary" className={statusTone[a.status] ?? ""}>
                                {a.status.replaceAll("_", " ")}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button size="sm" variant="outline" onClick={() => setSelected(a)}>
                                Open
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <ReviewDialog
            application={selected}
            onOpenChange={(open) => !open && setSelected(null)}
            busy={decide.isPending}
            onDecide={(status, notes) =>
              selected && decide.mutate({ id: selected.id, status, notes })
            }
          />
        </TabsContent>


        <TabsContent value="accreditation-checklist" className="mt-4">
          {universityId ? (
            <AccreditationChecklistManager
              universityId={universityId}
              universityName={university?.name}
              universityShortCode={university?.short_code ?? null}
            />
          ) : null}
        </TabsContent>

        <TabsContent value="approvals" className="mt-4">
          <UniversityAccreditationApprovals accIds={scopedIds} />
        </TabsContent>

        <TabsContent value="accreditation-trends" className="mt-4 space-y-6">
          <AccreditationBreakdown accIds={scopedIds} />
          <AccreditationOutcomesReport accIds={scopedIds} title={`Accreditation results across ${ownershipFilter === "all" ? "our" : `our ${OWNERSHIP_LABEL[ownershipFilter].toLowerCase()}`} residences`} />
          <AccreditationTrendsReport accIds={scopedIds} title={`Accreditation trends across ${ownershipFilter === "all" ? "our" : `our ${OWNERSHIP_LABEL[ownershipFilter].toLowerCase()}`} residences`} />
        </TabsContent>

        <TabsContent value="campus-maintenance" className="mt-4">
          <CampusMaintenance universityId={universityId} />
        </TabsContent>
        <TabsContent value="repairs" className="mt-4">
          <ResidenceRepairsDashboard
            residences={scopedResidences.map((r) => ({ id: r.id, name: r.name, ownership: r.ownership }))}
            scopeLabel={ownershipFilter === "all" ? "All residences" : OWNERSHIP_LABEL[ownershipFilter]}
            campusUniversityId={(!departments || departments.includes("facilities")) && ownershipFilter !== "private" ? universityId || null : null}
          />
        </TabsContent>
        <TabsContent value="issues" className="mt-4">
          <ResidenceIssuesInsights residences={scopedResidences.map((r) => ({ id: r.id, name: r.name }))} />
        </TabsContent>

        <TabsContent value="leases" className="mt-4">
          {universityId ? <LeasesTab universityId={universityId} /> : null}
        </TabsContent>
        <TabsContent value="opportunities" className="mt-4">
          {universityId ? <OpportunitiesTab universityId={universityId} /> : null}
        </TabsContent>

        <TabsContent value="funding" className="mt-4 space-y-4">
          {universityId ? <FundedListUpload universityId={universityId} /> : null}
          {universityId ? <UniversityFundingTab universityId={universityId} /> : null}
        </TabsContent>

        <TabsContent value="bulk-applications" className="mt-4">
          {universityId ? (
            <ApplicationsUpload universityId={universityId} residences={(residences.data ?? []).map((r) => ({ id: r.id, name: r.name }))} />
          ) : null}
        </TabsContent>

        <TabsContent value="funded-report" className="mt-4">
          {universityId ? <FundedResidenceReport universityId={universityId} universityName={university?.name ?? "University"} /> : null}
        </TabsContent>

        <TabsContent value="nexus" className="mt-4">
          {universityId ? <NexusTab universityId={universityId} /> : null}
        </TabsContent>

        <TabsContent value="alumni" className="mt-4">
          {universityId ? (
            <UniversityAlumniTab universityId={universityId} universityName={university?.name ?? "your university"} />
          ) : null}
        </TabsContent>

        <TabsContent value="accounts" className="mt-4">
          {universityId ? <AccountsTab universityId={universityId} /> : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold text-primary">{value}</p>
      </CardContent>
    </Card>
  );
}

type NexusOverview = {
  students_count: number;
  nexus_profiles: number;
  opportunity_apps_total: number;
  opportunity_interested: number;
  opportunity_applied: number;
  opportunity_interview: number;
  opportunity_offer: number;
  gap_requests_total: number;
  gap_pending: number;
  gap_approved: number;
  gap_funded: number;
  academic_goals_active: number;
  active_opportunities: number;
};

function NexusTab({ universityId }: { universityId: string }) {
  const overview = useQuery({
    queryKey: ["up-nexus", universityId],
    queryFn: async (): Promise<NexusOverview | null> => {
      const { data, error } = await supabase.rpc("university_nexus_overview" as never, {
        _university_id: universityId,
      } as never);
      if (error) throw error;
      const rows = (data ?? []) as unknown as NexusOverview[];
      return rows[0] ?? null;
    },
  });

  if (overview.isLoading) {
    return <Skeleton className="h-40 w-full" />;
  }
  if (overview.isError || !overview.data) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          The Nexus overview could not be loaded for this institution. Your account may not be
          linked to it — try Refresh data above.
        </CardContent>
      </Card>
    );
  }
  const n = overview.data;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Grow-Link Nexus overview</CardTitle>
          <CardDescription>
            Opportunity, gap-funding and study-goal activity for this institution's students.
            Totals only — no individual student details are shown here.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Students on your campuses" value={String(n.students_count)} />
        <Stat label="Nexus profiles" value={String(n.nexus_profiles)} />
        <Stat label="Active academic goals" value={String(n.academic_goals_active)} />
        <Stat label="Opportunities open platform-wide" value={String(n.active_opportunities)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Opportunity applications</CardTitle>
            <CardDescription>
              {n.opportunity_apps_total} in total from your students.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Stage</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Interested</TableCell>
                  <TableCell className="text-right">{n.opportunity_interested}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Applied</TableCell>
                  <TableCell className="text-right">{n.opportunity_applied}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Interview</TableCell>
                  <TableCell className="text-right">{n.opportunity_interview}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Offer</TableCell>
                  <TableCell className="text-right">{n.opportunity_offer}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Gap funding requests</CardTitle>
            <CardDescription>
              {n.gap_requests_total} in total from your students.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Requests</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Awaiting review</TableCell>
                  <TableCell className="text-right">{n.gap_pending}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Approved</TableCell>
                  <TableCell className="text-right">{n.gap_approved}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Funded</TableCell>
                  <TableCell className="text-right">{n.gap_funded}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function NewResidenceCard({
  universityId,
  universityShort,
  campuses,
  onCreated,
}: {
  universityId: string;
  universityShort: string | null;
  campuses: Campus[];
  onCreated: () => void;
}) {
  const [form, setForm] = useState({ name: "", campus_id: "", address: "", total_rooms: "", ownership: "private" as Ownership });

  const create = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Give the residence a name.");
      if (!form.campus_id) throw new Error("Choose the campus it belongs to.");
      const { error } = await supabase.from("accommodations").insert({
        name: form.name.trim(),
        campus_id: form.campus_id,
        address: form.address.trim() || null,
        total_rooms: form.total_rooms ? Number(form.total_rooms) : 0,
        ownership: form.ownership,
        owner_university_id: form.ownership === "university" ? universityId : null,
        owner_company: form.ownership === "university" ? `${universityShort ?? "University"} Student Housing` : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Residence added.");
      setForm({ name: "", campus_id: "", address: "", total_rooms: "", ownership: "private" });
      onCreated();
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not add the residence."),
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4" aria-hidden /> Add a residence
        </CardTitle>
        <CardDescription>New residences start as drafts until accreditation is complete. University-owned residences have your Student Housing unit as landlord.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="up-ownership">Type of accommodation</Label>
            <Select value={form.ownership} onValueChange={(v) => setForm((f) => ({ ...f, ownership: v as Ownership }))}>
              <SelectTrigger id="up-ownership" className="max-w-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="private">Private accommodation (landlord-owned)</SelectItem>
                <SelectItem value="university">University-owned (landlord: {universityShort ?? "university"} Student Housing)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="up-name">Residence name</Label>
            <Input
              id="up-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <Label htmlFor="up-campus">Campus</Label>
            <Select
              value={form.campus_id}
              onValueChange={(v) => setForm((f) => ({ ...f, campus_id: v }))}
            >
              <SelectTrigger id="up-campus"><SelectValue placeholder="Choose a campus" /></SelectTrigger>
              <SelectContent>
                {campuses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="up-address">Address</Label>
            <Input
              id="up-address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            />
          </div>
          <div>
            <Label htmlFor="up-rooms">Total rooms</Label>
            <Input
              id="up-rooms"
              type="number"
              min={0}
              value={form.total_rooms}
              onChange={(e) => setForm((f) => ({ ...f, total_rooms: e.target.value }))}
            />
          </div>
        </div>
        <Button onClick={() => create.mutate()} disabled={create.isPending || campuses.length === 0}>
          <Plus className="mr-2 h-4 w-4" aria-hidden /> Add residence
        </Button>
        {campuses.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This institution has no campuses yet — add one under Campuses first.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Change who owns a residence, and open landlord tools for university-owned residences (Student Housing is their landlord). */
function OwnershipActions({ residence, universityId, onChanged }: { residence: Residence; universityId: string; onChanged: () => void }) {
  const change = useMutation({
    mutationFn: async (to: Ownership) => {
      const { error } = await supabase
        .from("accommodations")
        .update({ ownership: to, owner_university_id: to === "university" ? universityId : null })
        .eq("id", residence.id);
      if (error) throw error;
    },
    onSuccess: (_d, to) => {
      toast.success(to === "university" ? `${residence.name} is now university-owned.` : `${residence.name} is now private accommodation.`);
      onChanged();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not change the ownership."),
  });
  const isUni = residence.ownership === "university";
  return (
    <div className="flex justify-end gap-2 whitespace-nowrap">
      {isUni && (
        <Button size="sm" variant="outline" asChild>
          <Link to="/admin/provider-dashboard" search={{ b: residence.id } as never}>Manage as landlord</Link>
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={change.isPending} onClick={() => change.mutate(isUni ? "private" : "university")}>
        {isUni ? "Mark as private" : "Mark as university-owned"}
      </Button>
    </div>
  );
}

function ReviewDialog({
  application,
  onOpenChange,
  busy,
  onDecide,
}: {
  application: Application | null;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onDecide: (status: "under_review" | "waitlisted" | "approved" | "rejected", notes?: string) => void;
}) {
  const [notes, setNotes] = useState("");

  useEffect(() => {
    setNotes(application?.screening_notes ?? "");
  }, [application?.id, application?.screening_notes]);

  const documents = useQuery({
    queryKey: ["up-app-docs", application?.id],
    enabled: !!application?.id,
    queryFn: async (): Promise<AppDocument[]> => {
      const { data, error } = await supabase
        .from("application_documents")
        .select("id, doc_type, title, storage_path, created_at")
        .eq("application_id", application!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AppDocument[];
    },
  });

  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage
      .from("application-documents")
      .createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      toast.error("Could not open that document.");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const decidable = application ? PENDING_STATUSES.includes(application.status) : false;

  return (
    <Dialog open={!!application} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{application?.applicant_full_name || application?.student_name || "Application"}</DialogTitle>
          <DialogDescription>
            {application?.student_number ? `Student number ${application.student_number} · ` : ""}
            {application?.campus_name ?? "Campus not set"}
          </DialogDescription>
        </DialogHeader>

        {application ? (
          <div className="space-y-5">
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <Detail label="Residence applied to" value={application.residence_name} />
              <Detail label="Room preference" value={application.preferred_room_type?.replaceAll("_", " ")} />
              <Detail label="Academic year" value={application.academic_year ? String(application.academic_year) : null} />
              <Detail label="Submitted" value={fmtDate(application.submitted_at)} />
              <Detail label="Funding" value={application.funding_type?.replaceAll("_", " ")} />
              <Detail label="Funder / payer" value={application.funder_name} />
              <Detail label="Email" value={application.student_email} />
              <Detail label="Current status" value={application.status.replaceAll("_", " ")} />
            </div>

            {application.notes ? (
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Student's note</p>
                <p className="mt-1 text-sm">{application.notes}</p>
              </div>
            ) : null}

            <div>
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Supporting documents</p>
              {documents.isLoading ? (
                <Skeleton className="h-16 w-full" />
              ) : (documents.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing uploaded yet — set the application to “Under review” and ask the student for their documents.
                </p>
              ) : (
                <ul className="space-y-2">
                  {(documents.data ?? []).map((d) => (
                    <li key={d.id} className="flex items-center justify-between rounded-md border p-2 text-sm">
                      <span className="truncate">
                        <span className="font-medium capitalize">{d.doc_type.replaceAll("_", " ")}</span>
                        {d.title ? <span className="text-muted-foreground"> — {d.title}</span> : null}
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => void openDoc(d.storage_path)}>
                        View
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <Label htmlFor="up-decision-notes">Decision note (visible to housing staff)</Label>
              <Textarea
                id="up-decision-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Bursary confirmed for 2026 — approve for a single room."
              />
            </div>

            {decidable ? (
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={() => onDecide("under_review", notes)}>
                  <Clock className="mr-1 h-4 w-4" aria-hidden /> Mark under review
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => onDecide("waitlisted", notes)}>
                  Waitlist
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => onDecide("rejected", notes)}>
                  <X className="mr-1 h-4 w-4" aria-hidden /> Decline
                </Button>
                <Button disabled={busy} onClick={() => onDecide("approved", notes)}>
                  <Check className="mr-1 h-4 w-4" aria-hidden /> Approve
                </Button>
              </div>
            ) : (
              <p className="text-right text-sm text-muted-foreground">
                Decided {fmtDate(application.reviewed_at)}.
              </p>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 capitalize">{value || "—"}</p>
    </div>
  );
}

function OverviewTab({
  residences,
  residencesLoading,
  applications,
  applicationsLoading,
  pending,
}: {
  residences: Residence[];
  residencesLoading: boolean;
  applications: Application[];
  applicationsLoading: boolean;
  pending: Application[];
}) {
  const accredited = residences.filter((r) => r.accreditation_status === "accredited");
  const approved = applications.filter((a) => a.status === "approved" || a.status === "room_allocated");
  const beds = residences.reduce((s, r) => s + (r.total_rooms ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Accredited residences (incl. conditional)" value={residencesLoading ? "…" : String(accredited.length)} />
        <Stat label="Rooms listed" value={residencesLoading ? "…" : String(beds)} />
        <Stat label="Applications awaiting a decision" value={applicationsLoading ? "…" : String(pending.length)} />
        <Stat label="Approved placements" value={applicationsLoading ? "…" : String(approved.length)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Approved residences</CardTitle>
            <CardDescription>Accredited and ready to place students.</CardDescription>
          </CardHeader>
          <CardContent>
            {residencesLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : accredited.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                None accredited yet — residences appear here once accreditation is granted.
              </p>
            ) : (
              <ul className="space-y-2">
                {accredited.slice(0, 8).map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                  >
                    <div>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-xs text-muted-foreground">{r.campuses?.name ?? "—"}</p>
                    </div>
                    <Badge variant="secondary">{r.total_rooms ?? 0} rooms</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Pending applications</CardTitle>
            <CardDescription>Open the Applications tab to record a decision.</CardDescription>
          </CardHeader>
          <CardContent>
            {applicationsLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : pending.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing is waiting on you right now.</p>
            ) : (
              <ul className="space-y-2">
                {pending.slice(0, 8).map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                  >
                    <div>
                      <p className="font-medium">
                        {a.applicant_full_name ?? a.student_name ?? "Student"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {a.residence_name ?? a.campus_name ?? "—"} · {fmtDate(a.submitted_at)}
                      </p>
                    </div>
                    <Badge className={statusTone[a.status] ?? ""}>
                      {a.status.replaceAll("_", " ")}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

    </div>
  );
}

type StaffAccount = {
  userId: string;
  fullName: string | null;
  email: string | null;
  roles: string[];
  departments: string[];
  since: string;
};

function AccountsTab({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listUniversityAccounts);
  const createFn = useServerFn(createUniversityAccount);
  const resetFn = useServerFn(sendUniversityAccountReset);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"university_staff" | "campus_admin" | "alumni_officer">("university_staff");
  const { roles: myRoles, departments: myDepartments } = useCan();
  const grantable = grantableDepartments(myRoles, myDepartments ?? (myRoles.includes("university_staff") ? null : [...DEPARTMENTS]));
  const [departments, setDepartments] = useState<Department[]>([]);
  const canEditDepartments = myRoles.includes("super_admin") || myRoles.includes("grow_link_admin");
  const saveDepartments = useMutation({
    mutationFn: async (v: { userId: string; departments: Department[] }) => {
      const { error } = await supabase.rpc("set_staff_departments" as never, { _user_id: v.userId, _departments: v.departments } as never);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Departments updated."); void qc.invalidateQueries({ queryKey: ["up-accounts", universityId] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const accounts = useQuery({
    queryKey: ["up-accounts", universityId],
    queryFn: async (): Promise<StaffAccount[]> =>
      (await listFn({ data: { universityId } })) as StaffAccount[],
  });

  const create = useMutation({
    mutationFn: async () =>
      await createFn({ data: { universityId, fullName, email, role, departments } }),
    onSuccess: (res: { invited: boolean; emailed: boolean }) => {
      toast.success(
        res.emailed
          ? "Account ready — we emailed a one-time sign-in link that expires in 24 hours."
          : res.invited
            ? "Account created. Email delivery is not connected, so share the sign-in link yourself."
            : "Existing login linked to this institution.",
      );
      setFullName("");
      setEmail("");
      setDepartments([]);
      void qc.invalidateQueries({ queryKey: ["up-accounts", universityId] });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not create the account."),
  });

  const reset = useMutation({
    mutationFn: async (addr: string) => await resetFn({ data: { universityId, email: addr } }),
    onSuccess: (res: { emailed: boolean; link: string | null }) => {
      if (res.emailed) toast.success("Password reset link emailed.");
      else if (res.link) {
        void navigator.clipboard?.writeText(res.link);
        toast.success("Email is not connected — reset link copied to your clipboard.");
      }
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not send the reset link."),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4 text-primary" aria-hidden /> Add an institution account
          </CardTitle>
          <CardDescription>
            The person gets their own login, sees only this institution's campuses, residences and
            applications, and receives a link to set their password.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="ua-name">Full name</Label>
            <Input id="ua-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ua-email">Work email</Label>
            <Input
              id="ua-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ua-role">Access level</Label>
            <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
              <SelectTrigger id="ua-role" aria-label="Access level">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="university_staff">Institution staff</SelectItem>
                <SelectItem value="campus_admin">Institution admin</SelectItem>
                <SelectItem value="alumni_officer">Graduate &amp; alumni office</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2 lg:col-span-4">
            <Label>Department — what this person may see</Label>
            <div className="flex flex-wrap gap-4">
              {grantable.map((d) => (
                <label key={d} className="flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={departments.includes(d)}
                    onCheckedChange={(c) => setDepartments(c ? [...departments, d] : departments.filter((x) => x !== d))}
                  />
                  <span><span className="font-medium">{DEPARTMENT_LABELS[d]}</span><span className="block text-xs text-muted-foreground">{DEPARTMENT_DESCRIPTIONS[d]}</span></span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex items-end">
            <Button
              className="w-full"
              disabled={create.isPending || departments.length === 0}
              onClick={() => create.mutate()}
            >
              {create.isPending ? "Creating…" : "Create account"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">People with access</CardTitle>
        </CardHeader>
        <CardContent>
          {accounts.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : accounts.isError ? (
            <p className="py-4 text-sm text-destructive">
              {(accounts.error as Error)?.message ?? "Could not load accounts."}
            </p>
          ) : (accounts.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No accounts linked to this institution yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Access</TableHead>
                    <TableHead>Departments</TableHead>
                    <TableHead className="text-right">Password</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(accounts.data ?? []).map((a) => (
                    <TableRow key={a.userId}>
                      <TableCell className="font-medium">{a.fullName ?? "—"}</TableCell>
                      <TableCell>{a.email ?? "—"}</TableCell>
                      <TableCell className="space-x-1">
                        {a.roles.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          a.roles.map((r) => (
                            <Badge key={r} variant="secondary" className="capitalize">
                              {r.replaceAll("_", " ")}
                            </Badge>
                          ))
                        )}
                      </TableCell>
                      <TableCell>
                        {canEditDepartments ? (
                          <div className="flex flex-wrap gap-2">
                            {DEPARTMENTS.map((d) => (
                              <label key={d} className="flex items-center gap-1 text-xs">
                                <Checkbox
                                  checked={a.departments.includes(d)}
                                  disabled={saveDepartments.isPending}
                                  onCheckedChange={(c) => {
                                    const next = c ? [...a.departments, d] : a.departments.filter((x) => x !== d);
                                    if (next.length) saveDepartments.mutate({ userId: a.userId, departments: next as Department[] });
                                  }}
                                />
                                {DEPARTMENT_LABELS[d]}
                              </label>
                            ))}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {a.departments.map((d) => (
                              <Badge key={d} variant="outline">{DEPARTMENT_LABELS[d as Department] ?? d}</Badge>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!a.email || reset.isPending}
                          onClick={() => a.email && reset.mutate(a.email)}
                        >
                          <KeyRound className="mr-2 h-4 w-4" aria-hidden /> Send reset link
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
