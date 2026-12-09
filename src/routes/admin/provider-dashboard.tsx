import { ResidenceLocationCard } from "@/components/residence-location-card";
import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ClipboardCheck,
  DoorOpen,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  ReceiptText,
  Search as SearchIcon,
  Users,
  Wrench,
} from "lucide-react";

import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMyBuildings } from "@/lib/my-buildings";
import { useAccessChangeListener } from "@/lib/access-events";

import { PageHeader } from "@/components/page-header";
import { ProviderCompanyHeader } from "@/components/provider-company-header";
import { ProviderQuickActions } from "@/components/provider-quick-actions";
import { ProviderComplianceBox } from "@/components/provider-compliance-box";
import { LandlordPayoutReadinessCard } from "@/components/landlord-payout-readiness-card";
import { ProviderDocumentChecklist } from "@/components/provider-document-checklist";
import { ProviderServiceCoverage } from "@/components/provider-service-coverage";
import { ProviderActivityTimeline } from "@/components/provider-activity-timeline";

import { DownloadsCenter } from "@/components/downloads-center";
import { BuildingProviderDetails } from "@/components/building-provider-details";
import { ProviderAccreditationReports } from "@/components/provider-accreditation-reports";
import { ProviderLeasesToSign } from "@/components/university-lease-signing";
import { BuildingAccreditationDocuments } from "@/components/building-accreditation-documents";

import { AccessTroubleshooter } from "@/components/access-troubleshooter";
import { ProviderAccessHelper } from "@/components/provider-access-helper";
import { PaymentCsvImport } from "@/components/payment-csv-import";
import { MaintenanceWorkflowDialog } from "@/components/maintenance-workflow-dialog";
import { MaintenancePhotosDialog } from "@/components/maintenance-photos-dialog";
import { JobDocumentsDialog } from "@/components/job-documents-dialog";
import { ProviderMaintenanceRequestDialog } from "@/components/provider-maintenance-request-dialog";
import { ResidenceInsightsCard } from "@/components/residence-insights-card";
import { BuildingBursaryOverview } from "@/components/building-bursary-overview";
import { ResidencePhotoStrip } from "@/components/residence-photo-strip";
import { ProviderBuildingPhotos } from "@/components/provider-building-photos";
import { NotificationSlaCard } from "@/components/notification-sla-card";
import { ProviderNotificationSettingsCard } from "@/components/provider-notification-settings-card";

import { ResidentMessageDialog, type MessageRecipient } from "@/components/resident-message-dialog";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateSA } from "@/lib/dates";
import { companyDocUploaderIds } from "@/lib/compliance-doc-scope";

type Search = { b?: string };

export const Route = createFileRoute("/admin/provider-dashboard")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    b: typeof search["b"] === "string" && search["b"] ? String(search["b"]) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Residence dashboard — Grow-Link provider portal" },
      {
        name: "description",
        content:
          "Pooled view of students, allocations, maintenance, assets and invoices for your residences.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Acc = {
  id: string;
  name: string;
  campus?: string | null;
  address?: string | null;
  accreditation?: string | null;
};

const money = (n: number | null | undefined) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;
const dateZA = (v: string | null | undefined) => formatDateSA(v);

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="rounded-md bg-primary/10 p-2 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-xl font-semibold">{value}</div>
          {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
        </div>
      </CardContent>
    </Card>
  );
}

function Page() {
  const qc = useQueryClient();
  // Refetch buildings/rosters the moment an admin links or unlinks this account.
  useAccessChangeListener();

  const meQ = useQuery({
    queryKey: ["provider-dashboard", "me"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const myB = useMyBuildings();
  const { b: selectedId } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  // Buildings this account may operate (providers: only their own residences).
  const myBuildings = useMemo<Acc[]>(
    () =>
      (myB.data?.buildings ?? []).map((x) => ({
        id: x.id,
        name: x.name,
        address: x.address ?? null,
        accreditation: x.accreditation_status ?? null,
        campus: x.campus?.name
          ? x.campus.university?.name
            ? `${x.campus.name} — ${x.campus.university.name}`
            : x.campus.name
          : null,
      })),
    [myB.data],
  );

  // Quick find: free-text search plus campus / accreditation status filters.
  const [tab, setTab] = useState("students");
  const [q, setQ] = useState("");
  const [campusFilter, setCampusFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const campusOptions = useMemo(
    () => Array.from(new Set(myBuildings.map((b) => b.campus).filter(Boolean) as string[])).sort(),
    [myBuildings],
  );
  const statusOptions = useMemo(
    () =>
      Array.from(
        new Set(myBuildings.map((b) => b.accreditation).filter(Boolean) as string[]),
      ).sort(),
    [myBuildings],
  );
  const visibleBuildings = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return myBuildings.filter((b) => {
      if (campusFilter !== "all" && b.campus !== campusFilter) return false;
      if (statusFilter !== "all" && b.accreditation !== statusFilter) return false;
      if (!needle) return true;
      return [b.name, b.campus, b.address, b.accreditation]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [myBuildings, q, campusFilter, statusFilter]);

  // Fall back to the admin-configured default building portal when none is picked.
  const effectiveId = selectedId ?? myB.data?.defaultBuildingId ?? null;
  const selected = myBuildings.find((x) => x.id === effectiveId) ?? null;
  // Scope every panel below to the active sub-portal when one building is picked.
  const scoped = useMemo<Acc[]>(
    () => (selected ? [selected] : myBuildings),
    [selected, myBuildings],
  );
  // Buildings every summary panel works on: just the opened building, otherwise
  // the search/filter result (falling back to all of this account's buildings).
  const panelBuildings = useMemo<Acc[]>(
    () => (selected ? [selected] : visibleBuildings.length ? visibleBuildings : myBuildings),
    [selected, visibleBuildings, myBuildings],
  );
  // Accounts behind those buildings — company-wide documents belong to them:
  // owners, email-linked landlords, their active team, and the viewer themselves.
  const panelSourceBuildings = useMemo(() => {
    const ids = new Set(panelBuildings.map((b) => b.id));
    return (myB.data?.buildings ?? []).filter((b) => ids.has(b.id));
  }, [panelBuildings, myB.data]);
  const panelOwnersKey = [
    ...new Set(panelSourceBuildings.map((b) => b.owner_user_id).filter(Boolean)),
  ]
    .sort()
    .join(",");
  const panelEmailsKey = [
    ...new Set(
      panelSourceBuildings.map((b) => b.contact_email?.trim().toLowerCase()).filter(Boolean),
    ),
  ]
    .sort()
    .join(",");
  const docLinksQ = useQuery({
    queryKey: ["provider-dashboard", "doc-uploaders", panelOwnersKey, panelEmailsKey],
    enabled: !!myB.data,
    queryFn: async () => {
      const owners = panelOwnersKey ? panelOwnersKey.split(",") : [];
      const emails = panelEmailsKey ? panelEmailsKey.split(",") : [];
      const [team, accounts] = await Promise.all([
        owners.length
          ? supabase
              .from("provider_team_members")
              .select("owner_user_id, member_user_id")
              .in("owner_user_id", owners)
              .eq("status", "active")
          : Promise.resolve({
              data: [] as { owner_user_id: string; member_user_id: string | null }[],
            }),
        emails.length
          ? supabase.from("profiles").select("id, email").in("email", emails)
          : Promise.resolve({ data: [] as { id: string; email: string | null }[] }),
      ]);
      return { teamMembers: team.data ?? [], emailAccounts: accounts.data ?? [] };
    },
  });
  const panelOwnerIds = useMemo(
    () =>
      companyDocUploaderIds({
        buildings: panelSourceBuildings,
        viewerId: meQ.data ?? null,
        viewerSeesAll: !!myB.data?.seesAll,
        teamMembers: docLinksQ.data?.teamMembers ?? [],
        emailAccounts: docLinksQ.data?.emailAccounts ?? [],
      }),
    [panelSourceBuildings, meQ.data, myB.data?.seesAll, docLinksQ.data],
  );
  const accQ = { isLoading: myB.isLoading, data: scoped };

  const accIds = useMemo(() => scoped.map((a) => a.id), [scoped]);
  const accName = useMemo(() => Object.fromEntries(scoped.map((a) => [a.id, a.name])), [scoped]);
  const ready = accIds.length > 0;

  const allocQ = useQuery({
    enabled: ready,
    queryKey: ["provider-dashboard", "allocations", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocations")
        .select(
          "id, bed_label, lease_start, lease_end, monthly_rate, status, student_id, room_id, rooms!inner(id, room_number, accommodation_id), students(id, first_name, last_name, student_number, email, phone)",
        )
        .in("rooms.accommodation_id", accIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  // Room inventory per building, used for the occupancy summary cards.
  const roomsQ = useQuery({
    enabled: ready,
    queryKey: ["provider-dashboard", "rooms", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_number, capacity, accommodation_id")
        .in("accommodation_id", accIds)
        .order("room_number");
      if (error) throw error;
      return data ?? [];
    },
  });

  const appsQ = useQuery({
    enabled: ready,
    queryKey: ["provider-dashboard", "applications", accIds],
    queryFn: async () => {
      const list = accIds.join(",");
      const { data, error } = await supabase
        .from("applications")
        .select(
          "id, status, academic_year, preferred_room_type, submitted_at, accommodation_id, preferred_accommodation_id, applicant_full_name, student_id, students(first_name, last_name, student_number, email)",
        )
        .or(`accommodation_id.in.(${list}),preferred_accommodation_id.in.(${list})`)
        .order("submitted_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const maintQ = useQuery({
    enabled: ready,
    queryKey: ["provider-dashboard", "maintenance", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_requests")
        .select(
          "id, title, category, priority, status, area_type, common_area, reporter_name, reporter_role, accommodation_id, due_at, completed_at, completion_approved_at, completion_approval_notes, provider_notes, completed_by_name, final_cost, created_at",
        )
        .in("accommodation_id", accIds)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const allocIds = useMemo(() => (allocQ.data ?? []).map((a) => a.id), [allocQ.data]);

  const assetsQ = useQuery({
    enabled: allocIds.length > 0,
    queryKey: ["provider-dashboard", "assets", allocIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_verifications")
        .select(
          "id, verification_type, performed_at, notes, allocation_id, allocations!asset_verifications_allocation_id_fkey(bed_label, students(first_name, last_name, student_number), rooms(room_number, accommodations(name)))",
        )
        .in("allocation_id", allocIds)
        .order("performed_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const invoicesQ = useQuery({
    enabled: ready,
    queryKey: ["provider-dashboard", "invoices", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select(
          "id, reference, period_month, due_date, amount, amount_paid, status, accommodation_id, students(first_name, last_name)",
        )
        .in("accommodation_id", accIds)
        .order("period_month", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const messagesQ = useQuery({
    enabled: ready,
    queryKey: ["provider-dashboard", "messages", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resident_messages")
        .select("id, accommodation_id, audience, subject, body, recipient_count, created_at")
        .in("accommodation_id", accIds)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" }) => {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("applications")
        .update(
          status === "approved"
            ? { status, approved_at: now, reviewed_at: now }
            : { status, rejected_at: now, reviewed_at: now },
        )
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["provider-dashboard", "applications"] });
      toast.success(v.status === "approved" ? "Application approved" : "Application declined");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const allocations = useMemo(() => allocQ.data ?? [], [allocQ.data]);
  const students = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        number: string;
        email: string;
        residence: string;
        room: string;
        status: string;
      }
    >();
    for (const a of allocations) {
      const s = a.students;
      if (!s) continue;
      const room = a.rooms;
      map.set(s.id, {
        name: `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || "—",
        number: s.student_number ?? "—",
        email: s.email ?? "—",
        residence: accName[room?.accommodation_id ?? ""] ?? "—",
        room: `${room?.room_number ?? "—"}${a.bed_label ?? ""}`,
        status: a.status,
      });
    }
    return [...map.values()];
  }, [allocations, accName]);
  type StudentExportRow = (typeof students)[number];
  type AllocationExportRow = (typeof allocations)[number];
  type MaintenanceExportRow = NonNullable<typeof maintQ.data>[number];
  type InvoiceExportRow = NonNullable<typeof invoicesQ.data>[number];
  type AssetExportRow = NonNullable<typeof assetsQ.data>[number];

  const recipients = useMemo<MessageRecipient[]>(() => {
    const map = new Map<string, MessageRecipient>();
    for (const a of allocations) {
      const s = a.students;
      const accId = a.rooms?.accommodation_id;
      if (!s || !accId) continue;
      map.set(s.id, {
        id: s.id,
        name:
          `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || (s.student_number ?? "Student"),
        accommodationId: accId,
        room: `${a.rooms?.room_number ?? ""}${a.bed_label ?? ""}`,
      });
    }
    return [...map.values()].sort((x, y) => x.name.localeCompare(y.name));
  }, [allocations]);

  const pendingApps = (appsQ.data ?? []).filter((a) =>
    ["submitted", "under_review", "waitlisted"].includes(a.status),
  );
  const openMaint = (maintQ.data ?? []).filter(
    (m) => !["completed", "cancelled", "paid"].includes(m.status),
  );

  // Room-level occupancy per building: beds come from room capacity, occupied
  // beds from active allocations on those rooms.
  const roomStats = useMemo(() => {
    const rooms = roomsQ.data ?? [];
    const activeByRoom = new Map<string, number>();
    for (const a of allocations) {
      if (a.status !== "active" || !a.room_id) continue;
      activeByRoom.set(a.room_id, (activeByRoom.get(a.room_id) ?? 0) + 1);
    }
    return scoped.map((b) => {
      const mine = rooms.filter((r) => r.accommodation_id === b.id);
      const beds = mine.reduce((s, r) => s + Math.max(1, Number(r.capacity ?? 1)), 0);
      const occupiedBeds = mine.reduce(
        (s, r) => s + Math.min(activeByRoom.get(r.id) ?? 0, Math.max(1, Number(r.capacity ?? 1))),
        0,
      );
      const occupiedRooms = mine.filter((r) => (activeByRoom.get(r.id) ?? 0) > 0).length;
      const fullRooms = mine.filter(
        (r) => (activeByRoom.get(r.id) ?? 0) >= Math.max(1, Number(r.capacity ?? 1)),
      ).length;
      return {
        id: b.id,
        name: b.name,
        totalRooms: mine.length,
        occupiedRooms,
        availableRooms: mine.length - fullRooms,
        beds,
        occupiedBeds,
        availableBeds: Math.max(0, beds - occupiedBeds),
        rate: beds > 0 ? Math.round((occupiedBeds / beds) * 100) : 0,
      };
    });
  }, [roomsQ.data, allocations, scoped]);

  const outstanding = (invoicesQ.data ?? []).reduce(
    (sum, i) => sum + (Number(i.amount) - Number(i.amount_paid ?? 0)),
    0,
  );

  if (accQ.isLoading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={selected ? `${selected.name} — building portal` : "Residence dashboard"}
        description={
          selected
            ? "Residents, approvals, allocations, maintenance, assets and invoicing for this building only."
            : "Everything for your buildings in one place — residents, allocations, maintenance, asset verifications and rent invoicing."
        }
        actions={
          <>
            {selected ? (
              <Button asChild variant="outline">
                <Link to="/admin/transport" search={{ b: selected.id }}>
                  Bus schedule &amp; student reps
                </Link>
              </Button>
            ) : null}
            {selected ? (
              <Button asChild variant="outline">
                <Link to="/admin/cleaning" search={{ b: selected.id }}>
                  Cleaning
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link to="/admin/maintenance">Log maintenance</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/admin/bulk-import">Bulk upload</Link>
            </Button>
            <Button asChild>
              <Link to="/admin/invoices">Invoices</Link>
            </Button>
          </>
        }
      />

      {myBuildings.length >= 1 ? (
        <div className="mb-4 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search buildings, campus or address"
                className="h-9 w-full pl-7 sm:w-64"
                aria-label="Search buildings"
              />
            </div>
            <Select value={campusFilter} onValueChange={setCampusFilter}>
              <SelectTrigger className="h-9 w-48" aria-label="Filter by campus">
                <SelectValue placeholder="Campus" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All campuses</SelectItem>
                {campusOptions.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-52" aria-label="Filter by accreditation status">
                <SelectValue placeholder="Accreditation" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All accreditation</SelectItem>
                {statusOptions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s.replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {q || campusFilter !== "all" || statusFilter !== "all" ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setQ("");
                  setCampusFilter("all");
                  setStatusFilter("all");
                }}
              >
                Clear
              </Button>
            ) : null}

            <span className="text-xs text-muted-foreground">
              {visibleBuildings.length} of {myBuildings.length} buildings
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Building portal:</span>
            <Button
              size="sm"
              variant={selected ? "outline" : "default"}
              onClick={() => navigate({ search: {} })}
            >
              All my buildings ({myBuildings.length})
            </Button>
            {visibleBuildings.map((b) => (
              <Button
                key={b.id}
                size="sm"
                variant={selected?.id === b.id ? "default" : "outline"}
                onClick={() => navigate({ search: { b: b.id } })}
              >
                <Building2 className="mr-1 h-3.5 w-3.5" />
                {b.name}
              </Button>
            ))}
            {visibleBuildings.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                No buildings match these filters.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <ProviderCompanyHeader />
      {panelBuildings.length > 0 && panelBuildings.length <= 6 && (
        <div className="mb-4 space-y-2">
          {panelBuildings.map((b) => (
            <div key={b.id}>
              {panelBuildings.length > 1 && (
                <p className="mb-1 text-xs font-medium text-muted-foreground">{b.name}</p>
              )}
              <ResidenceLocationCard accommodationId={b.id} compact />
            </div>
          ))}
        </div>
      )}
      <ProviderQuickActions
        buildings={panelBuildings.map((b) => ({ id: b.id, name: b.name }))}
        {...(selected ? { defaultAccommodationId: selected.id } : {})}
        onMessageResidents={() => {
          setTab("messages");
          document
            .getElementById("provider-tabs")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />
      <ProviderComplianceBox
        buildings={panelBuildings.map((b) => ({ id: b.id, name: b.name }))}
        ownerIds={panelOwnerIds}
      />
      <LandlordPayoutReadinessCard
        buildings={panelBuildings.map((b) => ({ id: b.id, name: b.name }))}
      />
      <ProviderDocumentChecklist
        buildingIds={panelBuildings.map((b) => b.id)}
        ownerIds={panelOwnerIds}
      />
      <ProviderServiceCoverage
        buildings={panelBuildings.map((b) => ({
          id: b.id,
          name: b.name,
          campus: b.campus ?? null,
        }))}
      />
      <ProviderActivityTimeline
        buildings={panelBuildings.map((b) => ({ id: b.id, name: b.name }))}
      />

      {myB.isLoading ? null : (
        <>
          <ProviderAccessHelper result={myB.data} onRefresh={() => myB.refetch()} />
          <AccessTroubleshooter result={myB.data} onRefresh={() => void myB.refetch()} />
        </>
      )}

      <BuildingProviderDetails accIds={accIds} />

      <ProviderLeasesToSign accIds={accIds} />
      <ProviderAccreditationReports accIds={accIds} />

      <BuildingAccreditationDocuments
        buildings={panelBuildings.map((b) => ({ id: b.id, name: b.name }))}
      />

      {myB.isLoading ? (
        <Card>
          <CardHeader>
            <CardTitle>Loading your residences…</CardTitle>
            <CardDescription>Fetching the buildings linked to your account.</CardDescription>
          </CardHeader>
        </Card>
      ) : myB.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>Couldn't load your residences</CardTitle>
            <CardDescription>
              {(myB.error as Error)?.message ?? "Something went wrong loading your buildings."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => myB.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !ready ? (
        <Card>
          <CardHeader>
            <CardTitle>No residences linked yet</CardTitle>
            <CardDescription>
              {myB.data?.seesAll
                ? "No accommodations exist in the portfolio yet. Add a residence under Accommodations and it will appear here."
                : "Your account isn't linked to a building yet. Once your residence is accredited and linked, its residents, maintenance and invoices appear here."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Kpi icon={Building2} label="Residences" value={accIds.length} />
            <Kpi
              icon={Users}
              label="Resident students"
              value={students.length}
              hint={`${pendingApps.length} awaiting approval`}
            />
            <Kpi
              icon={KeyRound}
              label="Active allocations"
              value={allocations.filter((a) => a.status === "active").length}
            />
            <Kpi icon={Wrench} label="Open maintenance" value={openMaint.length} />
            <Kpi icon={ReceiptText} label="Outstanding rent" value={money(outstanding)} />
          </div>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle className="text-base">Rooms &amp; occupancy</CardTitle>
              <CardDescription>
                Total, occupied and available rooms for each of your buildings.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {roomsQ.isLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading rooms…
                </div>
              ) : roomStats.every((s) => s.totalRooms === 0) ? (
                <div className="text-sm text-muted-foreground">
                  No rooms captured yet. Add rooms to see occupancy here.
                </div>
              ) : (
                roomStats.map((s) => (
                  <div key={s.id} className="rounded-lg border p-4 transition hover:border-primary">
                    <div className="mb-3">
                      <ResidencePhotoStrip accommodationId={s.id} name={s.name} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to="/admin/provider-dashboard"
                        search={{ b: s.id }}
                        className="flex items-center gap-2 font-medium hover:text-primary underline underline-offset-2"
                        aria-label={`Open ${s.name} building portal`}
                      >
                        <DoorOpen className="h-4 w-4 text-primary" />
                        {s.name}
                      </Link>
                      <Badge variant={s.rate >= 90 ? "default" : "secondary"}>{s.rate}% full</Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-md bg-muted/50 p-2">
                        <div className="text-lg font-semibold">{s.totalRooms}</div>
                        <div className="text-[11px] text-muted-foreground">Total rooms</div>
                      </div>
                      <div className="rounded-md bg-muted/50 p-2">
                        <div className="text-lg font-semibold">{s.occupiedRooms}</div>
                        <div className="text-[11px] text-muted-foreground">Occupied</div>
                      </div>
                      <div className="rounded-md bg-muted/50 p-2">
                        <div className="text-lg font-semibold">{s.availableRooms}</div>
                        <div className="text-[11px] text-muted-foreground">Available</div>
                      </div>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {s.occupiedBeds} of {s.beds} beds occupied · {s.availableBeds} beds free
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {!selected && myBuildings.length > 1 ? (
            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="text-base">Your building portals</CardTitle>
                <CardDescription>
                  Open a building to manage only its residents, maintenance and invoices.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {myBuildings.map((b) => {
                  const beds = allocations.filter(
                    (a) => a.rooms?.accommodation_id === b.id && a.status === "active",
                  ).length;
                  const open = (maintQ.data ?? []).filter(
                    (m) =>
                      m.accommodation_id === b.id &&
                      !["completed", "cancelled", "paid"].includes(m.status),
                  ).length;
                  const due = (invoicesQ.data ?? [])
                    .filter((i) => i.accommodation_id === b.id)
                    .reduce((s, i) => s + (Number(i.amount) - Number(i.amount_paid ?? 0)), 0);
                  return (
                    <div
                      key={b.id}
                      className="rounded-lg border p-4 transition hover:border-primary hover:bg-accent/40"
                    >
                      <Link
                        to="/admin/provider-dashboard"
                        search={{ b: b.id }}
                        className="flex items-center gap-2 font-medium hover:text-primary underline underline-offset-2"
                        aria-label={`Open ${b.name} building portal`}
                      >
                        <Building2 className="h-4 w-4 text-primary" />
                        {b.name}
                      </Link>
                      <div className="mt-2 text-xs text-muted-foreground">
                        {beds} active leases · {open} open maintenance · {money(due)} outstanding
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate({ search: { b: b.id } })}
                        >
                          Focus dashboard
                        </Button>
                        <Button asChild size="sm" variant="ghost">
                          <Link to="/admin/provider-dashboard" search={{ b: b.id }}>
                            Open building
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          <Tabs value={tab} onValueChange={setTab} className="mt-6" id="provider-tabs">
            <TabsList className="flex-wrap">
              <TabsTrigger value="students">Students</TabsTrigger>
              <TabsTrigger value="applications">Approvals ({pendingApps.length})</TabsTrigger>
              <TabsTrigger value="allocations">Allocations</TabsTrigger>
              <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
              <TabsTrigger value="assets">Assets</TabsTrigger>
              <TabsTrigger value="invoices">Invoices &amp; payments</TabsTrigger>
              <TabsTrigger value="bursaries">Bursaries &amp; payouts</TabsTrigger>
              <TabsTrigger value="photos">Photos</TabsTrigger>
              <TabsTrigger value="insights">Insights</TabsTrigger>
              <TabsTrigger value="messages">Messages</TabsTrigger>
              <TabsTrigger value="notifications">Notifications</TabsTrigger>
              <TabsTrigger value="downloads">Reports &amp; templates</TabsTrigger>
            </TabsList>

            <TabsContent value="students">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Students assigned to your residences</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Student no.</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Residence</TableHead>
                        <TableHead>Room</TableHead>
                        <TableHead>Lease status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {students.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-muted-foreground">
                            No residents yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        students.map((s) => (
                          <TableRow key={`${s.number}-${s.room}`}>
                            <TableCell className="font-medium">{s.name}</TableCell>
                            <TableCell>{s.number}</TableCell>
                            <TableCell>{s.email}</TableCell>
                            <TableCell>{s.residence}</TableCell>
                            <TableCell>{s.room}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {s.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="applications">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Student Housing applications for your buildings
                  </CardTitle>
                  <CardDescription>
                    Approve or decline applicants. Room allocation happens on the Allocations page.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Applicant</TableHead>
                        <TableHead>Student no.</TableHead>
                        <TableHead>Year</TableHead>
                        <TableHead>Room type</TableHead>
                        <TableHead>Submitted</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Decision</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(appsQ.data ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center text-muted-foreground">
                            No applications yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        (appsQ.data ?? []).map((a) => (
                          <TableRow key={a.id}>
                            <TableCell className="font-medium">
                              {a.students
                                ? `${a.students.first_name} ${a.students.last_name}`
                                : (a.applicant_full_name ?? "—")}
                            </TableCell>
                            <TableCell>{a.students?.student_number ?? "—"}</TableCell>
                            <TableCell>{a.academic_year}</TableCell>
                            <TableCell className="capitalize">
                              {(a.preferred_room_type ?? "—").toString().replaceAll("_", " ")}
                            </TableCell>
                            <TableCell>{dateZA(a.submitted_at)}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {a.status.replaceAll("_", " ")}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  disabled={a.status === "approved" || decide.isPending}
                                  onClick={() => decide.mutate({ id: a.id, status: "approved" })}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={a.status === "rejected" || decide.isPending}
                                  onClick={() => decide.mutate({ id: a.id, status: "rejected" })}
                                >
                                  Decline
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="allocations">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Room allocations</CardTitle>
                  <CardDescription>
                    Manage leases in full on the{" "}
                    <Link to="/admin/allocations" className="underline">
                      Allocations
                    </Link>{" "}
                    page.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Residence</TableHead>
                        <TableHead>Room</TableHead>
                        <TableHead>Lease start</TableHead>
                        <TableHead>Lease end</TableHead>
                        <TableHead>Rate</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allocations.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center text-muted-foreground">
                            No allocations yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        allocations.map((a) => (
                          <TableRow key={a.id}>
                            <TableCell className="font-medium">
                              {a.students
                                ? `${a.students.first_name} ${a.students.last_name}`
                                : "—"}
                            </TableCell>
                            <TableCell>{accName[a.rooms?.accommodation_id ?? ""] ?? "—"}</TableCell>
                            <TableCell>{`${a.rooms?.room_number ?? "—"}${a.bed_label ?? ""}`}</TableCell>
                            <TableCell>{dateZA(a.lease_start)}</TableCell>
                            <TableCell>{dateZA(a.lease_end)}</TableCell>
                            <TableCell>{money(a.monthly_rate)}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {a.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="maintenance">
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">Maintenance</CardTitle>
                    <CardDescription>
                      Submit issues per building, attach photos and track status. Open a job to
                      record completion notes, who did the work and the final cost.
                    </CardDescription>
                  </div>
                  <ProviderMaintenanceRequestDialog
                    buildings={panelBuildings.map((b) => ({ id: b.id, name: b.name }))}
                    {...(selected ? { defaultAccommodationId: selected.id } : {})}
                  />
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Job</TableHead>
                        <TableHead>Residence</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Priority</TableHead>
                        <TableHead>Reported by</TableHead>
                        <TableHead>Logged</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Photos</TableHead>
                        <TableHead>Close</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(maintQ.data ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center text-muted-foreground">
                            No maintenance requests yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        (maintQ.data ?? []).map((m) => (
                          <TableRow key={m.id}>
                            <TableCell className="font-medium">{m.title}</TableCell>
                            <TableCell>{accName[m.accommodation_id ?? ""] ?? "—"}</TableCell>
                            <TableCell className="capitalize">
                              {(m.category ?? "—").replaceAll("_", " ")}
                            </TableCell>
                            <TableCell className="capitalize">{m.priority}</TableCell>
                            <TableCell>{m.reporter_name ?? "—"}</TableCell>
                            <TableCell>{dateZA(m.created_at)}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {m.status.replaceAll("_", " ")}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <MaintenancePhotosDialog
                                requestId={m.id}
                                requestTitle={m.title}
                                trigger={
                                  <Button size="sm" variant="ghost">
                                    Photos
                                  </Button>
                                }
                              />
                              <JobDocumentsDialog
                                requestId={m.id}
                                requestTitle={m.title}
                                side="landlord"
                                trigger={
                                  <Button size="sm" variant="ghost">
                                    Quotes &amp; invoices
                                  </Button>
                                }
                              />
                            </TableCell>
                            <TableCell>
                              <MaintenanceWorkflowDialog
                                requestId={m.id}
                                requestTitle={m.title}
                                status={m.status}
                                dueAt={m.due_at}
                                completedAt={m.completed_at}
                                completionApprovedAt={m.completion_approved_at}
                                completionApprovalNotes={m.completion_approval_notes}
                                providerNotes={m.provider_notes}
                                completedByName={m.completed_by_name}
                                finalCost={m.final_cost}
                                trigger={
                                  <Button size="sm" variant="outline">
                                    <ClipboardCheck className="mr-1 h-4 w-4" />
                                    Manage
                                  </Button>
                                }
                              />
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="assets">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Intake & exit asset verifications</CardTitle>
                  <CardDescription>
                    Record per-asset condition on the{" "}
                    <Link to="/admin/assets" className="underline">
                      Asset verification
                    </Link>{" "}
                    page.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Student no.</TableHead>
                        <TableHead>Residence</TableHead>
                        <TableHead>Room</TableHead>
                        <TableHead>Performed</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(assetsQ.data ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-muted-foreground">
                            No verifications recorded yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        (assetsQ.data ?? []).map((v) => {
                          const s = v.allocations?.students;
                          return (
                            <TableRow key={v.id}>
                              <TableCell>
                                <Badge variant="outline" className="capitalize">
                                  {v.verification_type}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-medium">
                                {s ? `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() : "—"}
                              </TableCell>
                              <TableCell>{s?.student_number ?? "—"}</TableCell>
                              <TableCell>
                                {v.allocations?.rooms?.accommodations?.name ?? "—"}
                              </TableCell>
                              <TableCell>{`${v.allocations?.rooms?.room_number ?? "—"}${v.allocations?.bed_label ?? ""}`}</TableCell>
                              <TableCell>{dateZA(v.performed_at)}</TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="invoices" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Rent invoices</CardTitle>
                  <CardDescription>
                    Invoices are raised on the 1st of each month and unpaid invoices get an
                    automatic daily reminder. Create or edit invoices on the{" "}
                    <Link to="/admin/invoices" className="underline">
                      Rental invoices
                    </Link>{" "}
                    page.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Period</TableHead>
                        <TableHead>Due</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Outstanding</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(invoicesQ.data ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center text-muted-foreground">
                            No invoices yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        (invoicesQ.data ?? []).map((i) => (
                          <TableRow key={i.id}>
                            <TableCell className="font-medium">
                              {i.reference ?? i.id.slice(0, 8)}
                            </TableCell>
                            <TableCell>
                              {i.students
                                ? `${i.students.first_name} ${i.students.last_name}`
                                : "—"}
                            </TableCell>
                            <TableCell>
                              {new Date(i.period_month).toLocaleDateString("en-ZA", {
                                month: "short",
                                year: "numeric",
                              })}
                            </TableCell>
                            <TableCell>{dateZA(i.due_date)}</TableCell>
                            <TableCell>{money(i.amount)}</TableCell>
                            <TableCell>
                              {money(Number(i.amount) - Number(i.amount_paid ?? 0))}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {i.status.replaceAll("_", " ")}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <PaymentCsvImport />

              <Card>
                <CardHeader className="flex flex-row items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  <div>
                    <CardTitle className="text-base">Bulk uploads</CardTitle>
                    <CardDescription>
                      Upload students, applications, allocations and rooms in one spreadsheet.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <Link to="/admin/bulk-import">
                      <FileSpreadsheet className="mr-1 h-4 w-4" />
                      Bulk import (Excel)
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/admin/rooms">
                      <DoorOpen className="mr-1 h-4 w-4" />
                      Rooms
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="bursaries">
              <BuildingBursaryOverview accIds={accIds} />
            </TabsContent>

            <TabsContent value="photos">
              <ProviderBuildingPhotos accIds={accIds} />
            </TabsContent>

            <TabsContent value="insights" className="space-y-4">
              <ResidenceInsightsCard />
              <NotificationSlaCard />
            </TabsContent>

            <TabsContent value="notifications">
              <ProviderNotificationSettingsCard userId={meQ.data ?? null} />
            </TabsContent>

            <TabsContent value="messages" className="space-y-4">
              <Card>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">Resident communication</CardTitle>
                    <CardDescription>
                      Send a notice to a whole building or message one resident directly.
                    </CardDescription>
                  </div>
                  <ResidentMessageDialog accommodations={accQ.data ?? []} recipients={recipients} />
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Sent</TableHead>
                        <TableHead>Residence</TableHead>
                        <TableHead>Audience</TableHead>
                        <TableHead>Subject</TableHead>
                        <TableHead>Recipients</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(messagesQ.data ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground">
                            No messages sent yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        (messagesQ.data ?? []).map((m) => (
                          <TableRow key={m.id}>
                            <TableCell>{dateZA(m.created_at)}</TableCell>
                            <TableCell>{accName[m.accommodation_id] ?? "—"}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {m.audience}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-medium">{m.subject}</TableCell>
                            <TableCell>{m.recipient_count ?? 0}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="downloads">
              <DownloadsCenter
                datasets={[
                  {
                    key: "students",
                    label: "Resident students",
                    filename: "grow-link-residents",
                    rows: students,
                    cols: [
                      { header: "Student", value: (r: StudentExportRow) => r.name },
                      { header: "Student no.", value: (r: StudentExportRow) => r.number },
                      { header: "Email", value: (r: StudentExportRow) => r.email },
                      { header: "Residence", value: (r: StudentExportRow) => r.residence },
                      { header: "Room", value: (r: StudentExportRow) => r.room },
                      { header: "Lease status", value: (r: StudentExportRow) => r.status },
                    ],
                  },
                  {
                    key: "allocations",
                    label: "Allocations",
                    filename: "grow-link-allocations",
                    rows: allocations,
                    cols: [
                      {
                        header: "Student",
                        value: (r: AllocationExportRow) =>
                          `${r.students?.first_name ?? ""} ${r.students?.last_name ?? ""}`.trim(),
                      },
                      {
                        header: "Residence",
                        value: (r: AllocationExportRow) =>
                          accName[r.rooms?.accommodation_id ?? ""] ?? "",
                      },
                      {
                        header: "Room",
                        value: (r: AllocationExportRow) =>
                          `${r.rooms?.room_number ?? ""}${r.bed_label ?? ""}`,
                      },
                      { header: "Lease start", value: (r: AllocationExportRow) => r.lease_start },
                      { header: "Lease end", value: (r: AllocationExportRow) => r.lease_end },
                      {
                        header: "Monthly rate",
                        value: (r: AllocationExportRow) => Number(r.monthly_rate ?? 0),
                      },
                      { header: "Status", value: (r: AllocationExportRow) => r.status },
                    ],
                  },
                  {
                    key: "maintenance",
                    label: "Maintenance requests",
                    filename: "grow-link-maintenance",
                    rows: maintQ.data ?? [],
                    cols: [
                      {
                        header: "Logged",
                        value: (r: MaintenanceExportRow) => dateZA(r.created_at),
                      },
                      {
                        header: "Residence",
                        value: (r: MaintenanceExportRow) => accName[r.accommodation_id ?? ""] ?? "",
                      },
                      { header: "Title", value: (r: MaintenanceExportRow) => r.title },
                      { header: "Category", value: (r: MaintenanceExportRow) => r.category },
                      { header: "Priority", value: (r: MaintenanceExportRow) => r.priority },
                      { header: "Status", value: (r: MaintenanceExportRow) => r.status },
                      {
                        header: "Reported by",
                        value: (r: MaintenanceExportRow) => r.reporter_name ?? "",
                      },
                    ],
                  },
                  {
                    key: "invoices",
                    label: "Invoices & payments",
                    filename: "grow-link-invoices",
                    rows: invoicesQ.data ?? [],
                    cols: [
                      { header: "Reference", value: (r: InvoiceExportRow) => r.reference ?? "" },
                      {
                        header: "Residence",
                        value: (r: InvoiceExportRow) => accName[r.accommodation_id ?? ""] ?? "",
                      },
                      {
                        header: "Student",
                        value: (r: InvoiceExportRow) =>
                          `${r.students?.first_name ?? ""} ${r.students?.last_name ?? ""}`.trim(),
                      },
                      { header: "Period", value: (r: InvoiceExportRow) => r.period_month },
                      { header: "Due", value: (r: InvoiceExportRow) => r.due_date },
                      { header: "Amount", value: (r: InvoiceExportRow) => Number(r.amount ?? 0) },
                      {
                        header: "Paid",
                        value: (r: InvoiceExportRow) => Number(r.amount_paid ?? 0),
                      },
                      { header: "Status", value: (r: InvoiceExportRow) => r.status },
                    ],
                  },
                  {
                    key: "assets",
                    label: "Asset verifications",
                    filename: "grow-link-asset-verifications",
                    rows: assetsQ.data ?? [],
                    cols: [
                      { header: "Date", value: (r: AssetExportRow) => dateZA(r.performed_at) },
                      { header: "Type", value: (r: AssetExportRow) => r.verification_type },
                      {
                        header: "Student",
                        value: (r: AssetExportRow) =>
                          `${r.allocations?.students?.first_name ?? ""} ${r.allocations?.students?.last_name ?? ""}`.trim(),
                      },
                      {
                        header: "Residence",
                        value: (r: AssetExportRow) =>
                          r.allocations?.rooms?.accommodations?.name ?? "",
                      },
                      {
                        header: "Room",
                        value: (r: AssetExportRow) =>
                          `${r.allocations?.rooms?.room_number ?? ""}${r.allocations?.bed_label ?? ""}`,
                      },
                      { header: "Notes", value: (r: AssetExportRow) => r.notes ?? "" },
                    ],
                  },
                ]}
                templates={[
                  {
                    key: "rooms",
                    label: "Rooms template",
                    description: "Room inventory per building, including shared beds (A/B).",
                    filename: "grow-link-rooms-template",
                    headers: [
                      "accommodation_name",
                      "room_number",
                      "bed_label",
                      "capacity",
                      "monthly_rate",
                      "room_type",
                    ],
                    sample: [["Fulo 45 P", "101", "A", 2, 3500, "sharing"]],
                  },
                  {
                    key: "students",
                    label: "Students template",
                    description: "Resident intake for bulk upload.",
                    filename: "grow-link-students-template",
                    headers: [
                      "first_name",
                      "last_name",
                      "student_number",
                      "email",
                      "phone",
                      "institution",
                      "campus",
                    ],
                    sample: [
                      [
                        "Thabo",
                        "Mokoena",
                        "20231234",
                        "thabo@example.ac.za",
                        "0821234567",
                        "University",
                        "Main campus",
                      ],
                    ],
                  },
                  {
                    key: "allocations",
                    label: "Allocations template",
                    description: "Existing leases to import against rooms.",
                    filename: "grow-link-allocations-template",
                    headers: [
                      "student_number",
                      "accommodation_name",
                      "room_number",
                      "bed_label",
                      "lease_start",
                      "lease_end",
                      "monthly_rate",
                    ],
                    sample: [
                      ["20231234", "Fulo 45 P", "101", "A", "2026-02-01", "2026-11-30", 3500],
                    ],
                  },
                  {
                    key: "payments",
                    label: "Payments template",
                    description: "Bulk payment capture against invoices.",
                    filename: "grow-link-payments-template",
                    headers: ["invoice_reference", "paid_at", "amount", "method", "note"],
                    sample: [["INV-0001", "2026-03-05", 3500, "eft", "March rent"]],
                  },
                ]}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
