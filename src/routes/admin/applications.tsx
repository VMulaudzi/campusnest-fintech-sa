import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { assertNoDoubleBooking, assertStudentNotDoubleAllocated, friendlyAllocationError } from "@/lib/allocation-conflicts";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, ArrowRight, User, MapPin, Calendar, History, RefreshCw, Search, X, Layers, CheckCircle2, Undo2, Clock3, XCircle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkAllocateDialog } from "@/components/bulk-allocate-dialog";
import { toast } from "sonner";
import { useCan } from "@/lib/rbac";
import { sendApplicationStatusEmail } from "@/lib/application-email.functions";
import { notifyRoomAllocated } from "@/lib/allocation-notify";
import { ApplicationAuditLog, ApplicationStatusSummary } from "@/components/application-audit-log";
import { ApplicationAiVerification } from "@/components/application-ai-verification";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { REASON_OPTIONS, reasonRequired, reasonLabel, formatReason, validateReason } from "@/lib/application-reasons";

/** Fire-and-forget applicant notification; never blocks the workflow. */
async function notifyApplicant(args: { id: string; to: Status; reason?: string; notes?: string }) {
  try {
    const res = await sendApplicationStatusEmail({
      data: { applicationId: args.id, status: args.to, reason: args.reason, notes: args.notes },
    });
    if (res?.sent) toast.success(`Applicant notified at ${res.to}`);
    else if (res?.reason === "no_email") toast.warning("No email on file — applicant not notified");
    else toast.warning("Status saved, but the notification email could not be sent");
  } catch {
    toast.warning("Status saved, but the notification email could not be sent");
  }
}


export const Route = createFileRoute("/admin/applications")({
  head: () => ({ meta: [{ title: "Applications — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Status = "submitted" | "under_review" | "approved" | "rejected" | "waitlisted" | "withdrawn" | "room_allocated";
type AppRow = {
  id: string; student_id: string; accommodation_id: string | null;
  preferred_accommodation_id?: string | null;
  academic_year: number; preferred_room_type: string | null;
  status: Status; submitted_at: string; reviewed_at: string | null;
  screening_notes: string | null; reason_code: string | null; reason_detail?: string | null;
  preferred_campus_id: string | null; priority_score: number;
  notes: string | null;
  under_review_at?: string | null; approved_at?: string | null; rejected_at?: string | null;
  waitlisted_at?: string | null; withdrawn_at?: string | null; allocated_at?: string | null;
  course_of_study?: string | null; year_of_study?: number | null; expected_completion_year?: number | null;
  next_of_kin_name?: string | null; next_of_kin_relationship?: string | null;
  next_of_kin_phone?: string | null; next_of_kin_email?: string | null;
  funding_type?: string | null; funder_name?: string | null; funding_reference?: string | null;
  funding_contact_person?: string | null; funding_contact_email?: string | null; funding_contact_phone?: string | null;
  funding_amount?: number | null;
  payer_name?: string | null; payer_relationship?: string | null; payer_id_number?: string | null;
  payer_phone?: string | null; payer_email?: string | null; payer_employer?: string | null;
  students?: { first_name: string; last_name: string; student_number: string | null; email: string | null; campus_id: string | null } | null;
  accommodations?: { name: string } | null;

};

const STATUSES: Status[] = ["submitted", "under_review", "approved", "room_allocated", "waitlisted", "rejected", "withdrawn"];
const STATUS_META: Record<Status, { label: string; badge: string; col: string }> = {
  submitted:      { label: "Submitted",      badge: "bg-muted text-foreground",   col: "border-border" },
  under_review:   { label: "Under review",   badge: "bg-info-soft text-info",     col: "border-info-soft" },
  approved:       { label: "Approved",       badge: "bg-success-soft text-success-ink", col: "border-success-soft" },
  room_allocated: { label: "Room allocated", badge: "bg-success-soft text-success-ink",     col: "border-success-ink" },
  waitlisted:     { label: "Waitlisted",     badge: "bg-warning-soft text-warning",   col: "border-warning-soft" },
  rejected:       { label: "Rejected",       badge: "bg-destructive-soft text-destructive-soft-foreground",       col: "border-destructive/40" },
  withdrawn:      { label: "Withdrawn",      badge: "bg-muted text-foreground", col: "border-border" },
};

/** Mirrors public.application_transition_allowed in the database. */
const ALLOWED_TRANSITIONS: Record<Status, Status[]> = {
  submitted:      ["under_review", "approved", "rejected", "waitlisted", "withdrawn"],
  under_review:   ["approved", "rejected", "waitlisted", "withdrawn"],
  waitlisted:     ["under_review", "approved", "rejected", "withdrawn"],
  approved:       ["room_allocated", "under_review", "rejected", "withdrawn"],
  room_allocated: ["approved", "withdrawn"],
  rejected:       ["under_review"],
  withdrawn:      ["under_review"],
};

/** Mirrors public.can_transition_application — decisions vs screening. */
const DECISION_STATUSES: Status[] = ["approved", "rejected", "room_allocated"];
const SCREENING_STATUSES: Status[] = ["under_review", "waitlisted"];

function useTransitionPermission() {
  const { roles, isSuper } = useCan();
  return (to: Status) => {
    if (isSuper) return true;
    const isProvider = roles.includes("accommodation_provider");
    const isDecider = roles.includes("manager") || roles.includes("campus_admin") || isProvider;
    if (DECISION_STATUSES.includes(to)) return isDecider;
    if (SCREENING_STATUSES.includes(to)) return isDecider || roles.includes("university_staff");
    if (to === "withdrawn") return isDecider;
    return false;
  };
}

const STATUS_TIMESTAMP_FIELDS: Array<{ status: Status; field: keyof AppRow }> = [
  { status: "under_review", field: "under_review_at" },
  { status: "waitlisted", field: "waitlisted_at" },
  { status: "approved", field: "approved_at" },
  { status: "room_allocated", field: "allocated_at" },
  { status: "rejected", field: "rejected_at" },
  { status: "withdrawn", field: "withdrawn_at" },
];


function Page() {
  const qc = useQueryClient();
  const [year, setYear] = useState<string>("all");
  const [view, setView] = useState<"pipeline" | "list">("pipeline");
  const [detail, setDetail] = useState<AppRow | null>(null);
  const [transition, setTransition] = useState<{ app: AppRow; to: Status } | null>(null);
  const [allocateFor, setAllocateFor] = useState<AppRow | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);

  // ---- Filters ----
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<Status[]>([]);
  const [universityFilter, setUniversityFilter] = useState<string>("all");
  const [campusFilter, setCampusFilter] = useState<string>("all");
  const [accommodationFilter, setAccommodationFilter] = useState<string>("all");
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [fundingFilter, setFundingFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const campusesQ = useQuery({
    queryKey: ["campuses-university-map"],
    staleTime: 300_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campuses")
        .select("id, name, university_id, universities(id, name)")
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        name: string;
        university_id: string | null;
        universities: { id: string; name: string } | null;
      }[];
    },
  });

  const universityOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of campusesQ.data ?? []) {
      if (c.universities?.id) map.set(c.universities.id, c.universities.name);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [campusesQ.data]);

  const campusToUniversity = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of campusesQ.data ?? []) if (c.university_id) m.set(c.id, c.university_id);
    return m;
  }, [campusesQ.data]);

  // A non-empty search box searches across ALL years and statuses.
  const searching = q.trim().length > 0;
  const effectiveYear = searching ? "all" : year;

  const appsQ = useQuery({
    queryKey: ["applications_pipeline", effectiveYear],
    queryFn: async () => {
      let query = supabase
        .from("applications")
        .select("*, students(first_name, last_name, student_number, email, campus_id), accommodations!applications_accommodation_id_fkey(name)");
      if (effectiveYear !== "all" && effectiveYear.trim() !== "") query = query.eq("academic_year", Number(effectiveYear));
      const { data, error } = await query
        .order("priority_score", { ascending: false })
        .order("submitted_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AppRow[];
    },
  });


  const yearsQ = useQuery({
    queryKey: ["applications_years"],
    queryFn: async () => {
      const { data, error } = await supabase.from("applications").select("academic_year");
      if (error) throw error;
      return Array.from(new Set((data ?? []).map((r) => Number(r.academic_year))))
        .sort((a, b) => b - a)
        .map(String);
    },
  });
  const yearOptions = useMemo(() => {
    const set = new Set<string>(yearsQ.data ?? []);
    set.add(String(new Date().getFullYear()));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [yearsQ.data]);

  const campusOptions = useMemo(() => {
    return (campusesQ.data ?? [])
      .filter((c) => universityFilter === "all" || c.university_id === universityFilter)
      .map((c) => ({ id: c.id, name: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [campusesQ.data, universityFilter]);

  const accommodationOptions = useMemo(() => {
    const map = new Map<string, string>();
    (appsQ.data ?? []).forEach((a) => {
      if (a.accommodation_id) map.set(a.accommodation_id, a.accommodations?.name ?? "Unnamed residence");
    });
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [appsQ.data]);

  const courseOptions = useMemo(() => {
    const set = new Set<string>();
    (appsQ.data ?? []).forEach((a) => { if (a.course_of_study?.trim()) set.add(a.course_of_study.trim()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [appsQ.data]);

  const fundingOptions = useMemo(() => {
    const set = new Set<string>();
    (appsQ.data ?? []).forEach((a) => { if (a.funding_type) set.add(a.funding_type); });
    return Array.from(set).sort();
  }, [appsQ.data]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (appsQ.data ?? []).filter((a) => {
      if (!searching && statusFilter.length > 0 && !statusFilter.includes(a.status)) return false;
      const campus = a.preferred_campus_id ?? a.students?.campus_id ?? null;
      if (universityFilter !== "all") {
        const uni = campus ? campusToUniversity.get(campus) ?? null : null;
        if (uni !== universityFilter) return false;
      }
      if (campusFilter !== "all" && campus !== campusFilter) return false;
      if (accommodationFilter !== "all") {
        const pref = a.accommodation_id ?? a.preferred_accommodation_id ?? null;
        if (pref !== accommodationFilter) return false;
      }
      if (courseFilter !== "all" && (a.course_of_study ?? "").trim() !== courseFilter) return false;
      if (fundingFilter !== "all" && (a.funding_type ?? "") !== fundingFilter) return false;
      const day = a.submitted_at?.slice(0, 10) ?? "";
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      if (needle) {
        const hay = [
          a.students?.first_name, a.students?.last_name, a.students?.student_number, a.students?.email,
          a.accommodations?.name, a.course_of_study, a.funder_name, a.notes, a.screening_notes,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [appsQ.data, q, searching, statusFilter, universityFilter, campusFilter, accommodationFilter, campusToUniversity, courseFilter, fundingFilter, fromDate, toDate]);

  const activeFilterCount =
    (q.trim() ? 1 : 0) + (statusFilter.length ? 1 : 0) + (universityFilter !== "all" ? 1 : 0) +
    (campusFilter !== "all" ? 1 : 0) + (accommodationFilter !== "all" ? 1 : 0) +
    (courseFilter !== "all" ? 1 : 0) + (fundingFilter !== "all" ? 1 : 0) + (fromDate ? 1 : 0) + (toDate ? 1 : 0);

  const clearFilters = () => {
    setQ(""); setStatusFilter([]); setUniversityFilter("all"); setCampusFilter("all");
    setAccommodationFilter("all"); setCourseFilter("all");
    setFundingFilter("all"); setFromDate(""); setToDate("");
  };

  const counts = useMemo(() => {
    const c = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
    filtered.forEach((a) => { c[a.status] = (c[a.status] ?? 0) + 1; });
    return c;
  }, [filtered]);

  const grouped = useMemo(() => {
    const g = Object.fromEntries(STATUSES.map((s) => [s, [] as AppRow[]])) as Record<Status, AppRow[]>;
    filtered.forEach((a) => g[a.status].push(a));
    return g;
  }, [filtered]);

  const move = useMutation({
    mutationFn: async ({ id, to, notes, reason, reasonDetail }: {
      id: string; to: Status; notes?: string; reason?: string; reasonDetail?: string;
    }) => {
      const invalid = validateReason(to, reason ?? "", reasonDetail ?? "");
      if (invalid) throw new Error(invalid);
      const patch: Partial<AppRow> = { status: to };
      if (notes !== undefined) patch.screening_notes = notes || null;
      if (reasonRequired(to)) {
        patch.reason_code = reason || null;
        patch.reason_detail = reasonDetail?.trim() || null;
      } else {
        patch.reason_code = null;
        patch.reason_detail = null;
      }
      const { error } = await supabase.from("applications").update(patch as never).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      toast.success("Application updated");
      qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
      setTransition(null);
      void notifyApplicant({
        id: vars.id,
        to: vars.to,
        reason: formatReason(vars.reason, vars.reasonDetail) ?? undefined,
        notes: vars.notes,
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkDecision = useMutation({
    mutationFn: async (to: "approved" | "rejected" | "waitlisted") => {
      const chosen = filtered.filter((app) => selected.includes(app.id));
      if (chosen.length === 0) throw new Error("Select at least one application");
      const reason_code = to === "rejected" ? "other" : to === "waitlisted" ? "pending_eligibility_review" : null;
      const reason_detail = to === "rejected" ? "Declined in bulk by the accommodation provider" : null;
      let changed = 0;
      for (const app of chosen) {
        if (!ALLOWED_TRANSITIONS[app.status].includes(to)) continue;
        const { error } = await supabase.from("applications").update({ status: to, reason_code, reason_detail } as never).eq("id", app.id);
        if (error) throw error;
        changed++;
      }
      return changed;
    },
    onSuccess: (count, status) => {
      toast.success(`${count} application${count === 1 ? "" : "s"} marked ${STATUS_META[status].label.toLowerCase()}`);
      setSelected([]);
      qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const retry = useMutation({
    mutationFn: async (app: AppRow) => {
      // 0) Guard: student must not already have an active/pending allocation
      const { data: existing, error: eExist } = await supabase
        .from("allocations")
        .select("id, room_id, status, application_id")
        .eq("student_id", app.student_id)
        .in("status", ["pending", "active"] as never)
        .limit(1);
      if (eExist) throw new Error(eExist.message);
      if (existing && existing.length > 0) {
        throw new Error("Student already has an active or pending allocation");
      }

      // 1) Application must target a specific building — retry never guesses across buildings
      if (!app.accommodation_id) {
        throw new Error("Application has no preferred accommodation — allocate manually");
      }

      // 2) Ensure the application is approved, walking the workflow one legal step at a time
      if (app.status !== "approved") {
        if (app.status === "rejected" || app.status === "withdrawn") {
          const { error: eR } = await supabase
            .from("applications")
            .update({ status: "under_review", reason_code: null, reason_detail: null } as never)
            .eq("id", app.id);
          if (eR) throw new Error(eR.message);
        }
        const { error: e0 } = await supabase
          .from("applications")
          .update({ status: "approved", reason_code: null, reason_detail: null } as never)
          .eq("id", app.id);
        if (e0) throw new Error(e0.message);
      }


      // 3) Pull rooms in the requested building only
      const start = new Date().toISOString().slice(0, 10);
      const end = `${app.academic_year}-12-31`;
      const { data: rooms, error } = await supabase
        .from("rooms")
        .select("id, room_number, room_type, capacity, monthly_rate, accommodation_id, allocations(id, status, lease_start, lease_end, bed_label)")
        .eq("accommodation_id", app.accommodation_id)
        .order("room_number");
      if (error) throw new Error(error.message);

      type R = {
        id: string; room_number: string; room_type: string; capacity: number;
        monthly_rate: number; accommodation_id: string;
        allocations: { status: string; lease_start: string; lease_end: string; bed_label: string | null }[];
      };
      const overlapCount = (r: R) =>
        (r.allocations ?? []).filter(
          (a) => ["pending", "active"].includes(a.status) && a.lease_start <= end && a.lease_end >= start,
        );

      const candidates = (rooms as unknown as R[] ?? [])
        .map((r) => {
          const overlaps = overlapCount(r);
          const takenBeds = overlaps.map((a) => a.bed_label).filter((b): b is string => !!b);
          return { r, free: r.capacity - overlaps.length, takenBeds };
        })
        .filter((x) => x.free > 0);

      if (candidates.length === 0) throw new Error("No rooms with capacity in the requested building");

      // Prefer matching room type, then most free beds
      candidates.sort((a, b) => {
        const typeA = app.preferred_room_type && a.r.room_type === app.preferred_room_type ? 0 : 1;
        const typeB = app.preferred_room_type && b.r.room_type === app.preferred_room_type ? 0 : 1;
        if (typeA !== typeB) return typeA - typeB;
        return b.free - a.free;
      });

      const pick = candidates[0];
      const bed =
        pick.r.capacity > 1
          ? ["A", "B", "C", "D"].slice(0, pick.r.capacity).find((b) => !pick.takenBeds.includes(b)) ?? null
          : null;

      await assertStudentNotDoubleAllocated(app.student_id, start, end, null, { roomId: pick.r.id });
      await assertNoDoubleBooking({
        roomId: pick.r.id,
        bedLabel: bed,
        leaseStart: start,
        leaseEnd: end,
        studentId: app.student_id,
      });

      const { error: eIns } = await supabase.from("allocations").insert({
        student_id: app.student_id,
        room_id: pick.r.id,
        application_id: app.id,
        lease_start: start,
        lease_end: end,
        monthly_rate: pick.r.monthly_rate,
        status: "active",
        bed_label: bed,
      } as never);
      if (eIns) throw new Error(friendlyAllocationError(eIns));
      return { room_number: pick.r.room_number, bed };
    },
    onSuccess: (res, app) => {
      toast.success(`Allocation created — Room ${res.room_number}${res.bed ? "-" + res.bed : ""}`);
      qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
      qc.invalidateQueries({ queryKey: ["table", "allocations"] });
      void notifyApplicant({ id: app.id, to: "room_allocated" });
    },
    onError: (e: Error, app) => {
      toast.error(e.message || "Retry failed — pick a room manually");
      setAllocateFor(app);
    },
  });


  // ---- Bulk allocation selection (approved applications only) ----
  const approvedInView = useMemo(() => filtered.filter((a) => a.status === "approved"), [filtered]);
  const selectedApps = useMemo(
    () => approvedInView.filter((a) => selected.includes(a.id)),
    [approvedInView, selected],
  );

  return (
    <div>
      <PageHeader title="Applications" description="Screen, approve and allocate student accommodation applications." />

      {selected.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border bg-card p-3 shadow-sm">
          <span className="mr-auto text-sm font-medium">{selected.length} selected</span>
          <Button size="sm" variant="outline" onClick={() => bulkDecision.mutate("waitlisted")} disabled={bulkDecision.isPending}>
            <Clock3 className="mr-1.5 h-4 w-4" /> Waiting list
          </Button>
          <Button size="sm" variant="destructive" onClick={() => bulkDecision.mutate("rejected")} disabled={bulkDecision.isPending}>
            <XCircle className="mr-1.5 h-4 w-4" /> Decline
          </Button>
          <Button size="sm" onClick={() => bulkDecision.mutate("approved")} disabled={bulkDecision.isPending}>
            <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <Label className="text-xs">Academic year</Label>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All years</SelectItem>
              {yearOptions.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-xs">View</Label>
          <Select value={view} onValueChange={(v) => setView(v as "pipeline" | "list")}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pipeline">Pipeline board</SelectItem>
              <SelectItem value="list">List</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-[220px] flex-1">
          <Label className="text-xs">Search</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Name, student no., email, residence, course, funder…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label className="text-xs">University / institution</Label>
          <Select
            value={universityFilter}
            onValueChange={(v) => { setUniversityFilter(v); setCampusFilter("all"); }}
          >
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All institutions</SelectItem>
              {universityOptions.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Campus</Label>
          <Select value={campusFilter} onValueChange={setCampusFilter}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All campuses</SelectItem>
              {campusOptions.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Preferred accommodation</Label>
          <Select value={accommodationFilter} onValueChange={setAccommodationFilter}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All residences</SelectItem>
              {accommodationOptions.map((a) => (
                <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Application status</Label>
          <Select
            value={statusFilter.length === 1 ? statusFilter[0] : "all"}
            onValueChange={(v) => setStatusFilter(v === "all" ? [] : [v as Status])}
          >
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {statusFilter.length > 1 ? `${statusFilter.length} statuses selected` : "All statuses"}
              </SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-xs">Course of study</Label>
          <Select value={courseFilter} onValueChange={setCourseFilter}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All courses</SelectItem>
              {courseOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Funding type</Label>
          <Select value={fundingFilter} onValueChange={setFundingFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All funding</SelectItem>
              {fundingOptions.map((f) => (
                <SelectItem key={f} value={f}>{f.replaceAll("_", " ")}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Submitted from</Label>
          <Input type="date" className="w-40" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <div>
          <Label className="text-xs">Submitted to</Label>
          <Input type="date" className="w-40" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} />
        </div>
        {activeFilterCount > 0 && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="mr-1 h-4 w-4" /> Clear ({activeFilterCount})
          </Button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => {
          const on = statusFilter.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setStatusFilter((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
              }
              className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Badge
                variant="secondary"
                className={`${STATUS_META[s].badge} cursor-pointer ${on ? "ring-2 ring-offset-1 ring-foreground/40" : "opacity-80"}`}
              >
                {STATUS_META[s].label}: {counts[s]}
              </Badge>
            </button>
          );
        })}
        <span className="ml-auto text-xs text-muted-foreground">
          Showing {filtered.length} of {(appsQ.data ?? []).length} applications
        </span>
      </div>

      {approvedInView.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <Layers className="h-4 w-4 text-muted-foreground" />
          <span className="text-muted-foreground">
            {approvedInView.length} approved application{approvedInView.length === 1 ? "" : "s"} ready for allocation
            {selectedApps.length > 0 && <> · <span className="font-medium text-foreground">{selectedApps.length} selected</span></>}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setView("list");
                setSelected(approvedInView.map((a) => a.id));
              }}
            >
              Select all approved
            </Button>
            {selectedApps.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
            )}
            <Button size="sm" disabled={selectedApps.length === 0} onClick={() => setBulkOpen(true)}>
              Bulk allocate ({selectedApps.length})
            </Button>
          </div>
        </div>
      )}

      {searching && (
        <div className="mb-4 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
          Searching <span className="font-medium text-foreground">“{q.trim()}”</span> across all academic years and statuses.
        </div>
      )}

      {appsQ.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : appsQ.isError ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Applications could not be loaded</p>
          <p className="mt-1 text-muted-foreground">{(appsQ.error as Error)?.message}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void appsQ.refetch()}>Try again</Button>
        </div>
      ) : view === "pipeline" ? (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          {STATUSES.map((s) => (
            <div key={s} className={`rounded-md border-t-4 bg-muted/30 ${STATUS_META[s].col}`}>
              <div className="p-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {STATUS_META[s].label} <span className="ml-1 text-foreground">({grouped[s].length})</span>
              </div>
              <div className="flex flex-col gap-2 p-2">
                {grouped[s].map((a) => (
                  <ApplicationCard key={a.id} app={a} onOpen={() => setDetail(a)} onMove={(to) => setTransition({ app: a, to })} onAllocate={() => setAllocateFor(a)} onRetry={() => retry.mutate(a)} retrying={retry.isPending && retry.variables?.id === a.id} />
                ))}
                {grouped[s].length === 0 && <p className="p-2 text-xs text-muted-foreground">No applications.</p>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ListView
          apps={filtered}
          onOpen={setDetail}
          onMove={(app, to) => setTransition({ app, to })}
          onAllocate={setAllocateFor}
          onRetry={(a) => retry.mutate(a)}
          retryingId={retry.isPending ? retry.variables?.id ?? null : null}
          selected={selected}
          onToggle={(id) =>
            setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
          }
          onToggleAll={(ids, on) =>
            setSelected((prev) => (on ? [...new Set([...prev, ...ids])] : prev.filter((x) => !ids.includes(x))))
          }
        />
      )}

      {detail && <DetailDialog app={detail} onClose={() => setDetail(null)} />}
      {transition && (
        <TransitionDialog
          app={transition.app}
          to={transition.to}
          onCancel={() => setTransition(null)}
          onConfirm={(payload) => move.mutate({ id: transition.app.id, to: transition.to, ...payload })}
          submitting={move.isPending}
        />
      )}
      {allocateFor && <AllocateDialog app={allocateFor} onClose={() => setAllocateFor(null)} />}
      {bulkOpen && (
        <BulkAllocateDialog
          apps={selectedApps}
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            setSelected([]);
            qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
            qc.invalidateQueries({ queryKey: ["table", "allocations"] });
            qc.invalidateQueries({ queryKey: ["bulk_alloc_rooms"] });
          }}
        />
      )}
    </div>
  );
}

function ApplicationCard({ app, onOpen, onMove, onAllocate, onRetry, retrying }: {
  app: AppRow; onOpen: () => void;
  onMove: (to: Status) => void; onAllocate: () => void;
  onRetry: () => void; retrying: boolean;
}) {
  const s = app.students;
  const name = s ? `${s.first_name} ${s.last_name}` : "Unknown student";
  return (
    <Card className="p-3 shadow-soft hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <button onClick={onOpen} className="text-left">
          <p className="font-medium leading-tight">{name}</p>
          {s?.student_number && <p className="text-xs text-muted-foreground">#{s.student_number}</p>}
        </button>
        <div className="flex items-center gap-1">
          <QuickDecision app={app} onMove={onMove} />
          <ApplicationHistoryButton app={app} />
          <RowActions app={app} onMove={onMove} onAllocate={onAllocate} onOpen={onOpen} onRetry={onRetry} retrying={retrying} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge className={STATUS_META[app.status].badge}>{STATUS_META[app.status].label}</Badge>
        <Badge variant="outline" className="font-normal">Filed {app.academic_year}</Badge>
      </div>
      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
        {app.accommodations?.name && (
          <p className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {app.accommodations.name}</p>
        )}
        {app.preferred_room_type && (
          <p>Prefers: {app.preferred_room_type.replaceAll("_", " ")}</p>
        )}
        <p className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {new Date(app.submitted_at).toLocaleDateString()}</p>
        {app.priority_score > 0 && (
          <p className="text-warning">Priority: {app.priority_score}</p>
        )}
      </div>
    </Card>
  );
}

function RowActions({ app, onMove, onAllocate, onOpen, onRetry, retrying }: {
  app: AppRow; onMove: (to: Status) => void; onAllocate: () => void; onOpen: () => void;
  onRetry: () => void; retrying: boolean;
}) {
  const mayMoveTo = useTransitionPermission();
  // "room_allocated" is set by the system when a placement is created, never picked manually.
  const moves = ALLOWED_TRANSITIONS[app.status].filter((to) => to !== "room_allocated" && mayMoveTo(to));
  const canAllocate = app.status === "approved" && mayMoveTo("room_allocated");
  const canRetry = canAllocate || (app.status === "waitlisted" && mayMoveTo("approved")) ||
    (app.status === "rejected" && app.reason_code === "no_room_available" && mayMoveTo("approved"));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onOpen}><History className="mr-2 h-4 w-4" /> View history</DropdownMenuItem>
        {moves.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Move to</DropdownMenuLabel>
            {moves.map((to) => (
              <DropdownMenuItem key={to} onClick={() => onMove(to)}>
                <ArrowRight className="mr-2 h-4 w-4" /> {STATUS_META[to].label}
              </DropdownMenuItem>
            ))}
          </>
        )}
        {canAllocate && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onAllocate}>
              <User className="mr-2 h-4 w-4" /> Create allocation
            </DropdownMenuItem>
          </>
        )}
        {canRetry && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onRetry} disabled={retrying}>
              <RefreshCw className={`mr-2 h-4 w-4 ${retrying ? "animate-spin" : ""}`} /> {retrying ? "Retrying…" : "Retry allocation"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One-click Under review ⇄ Approved shortcut; always opens the confirmation dialog. */
function QuickDecision({ app, onMove, className }: {
  app: AppRow; onMove: (to: Status) => void; className?: string;
}) {
  const mayMoveTo = useTransitionPermission();
  if (app.status === "under_review" && mayMoveTo("approved")) {
    return (
      <Button size="sm" className={`h-7 gap-1 px-2 text-xs ${className ?? ""}`} onClick={() => onMove("approved")}>
        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
      </Button>
    );
  }
  if (app.status === "approved" && mayMoveTo("under_review")) {
    return (
      <Button size="sm" variant="outline" className={`h-7 gap-1 px-2 text-xs ${className ?? ""}`} onClick={() => onMove("under_review")}>
        <Undo2 className="h-3.5 w-3.5" /> Back to review
      </Button>
    );
  }
  return null;
}

/** Per-application status history panel, openable straight from the board. */
function ApplicationHistoryButton({ app }: { app: AppRow }) {
  const [open, setOpen] = useState(false);
  const s = app.students;
  const name = s ? `${s.first_name} ${s.last_name}` : "Application";
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0"
        title="Status history"
        aria-label={`Status history for ${name}`}
        onClick={() => setOpen(true)}
      >
        <History className="h-4 w-4" />
      </Button>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Status history — {name}</DialogTitle>
              <DialogDescription className="sr-only">Read-only timeline of every status change on this application, with timestamps and the admin who made each change.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <p className="text-xs text-muted-foreground">
                Every status change with its exact timestamp and the admin who made it.
              </p>
              <ApplicationStatusSummary applicationId={app.id} />
              <div className="max-h-[55vh] overflow-auto pr-1">
                <ApplicationAuditLog applicationId={app.id} />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}





function ListView({ apps, onOpen, onMove, onAllocate, onRetry, retryingId, selected, onToggle, onToggleAll }: {
  apps: AppRow[];
  onOpen: (a: AppRow) => void;
  onMove: (app: AppRow, to: Status) => void;
  onAllocate: (app: AppRow) => void;
  onRetry: (a: AppRow) => void;
  retryingId: string | null;
  selected: string[];
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[], on: boolean) => void;
}) {
  const selectableIds = apps.filter((a) => a.status !== "room_allocated" && a.status !== "withdrawn").map((a) => a.id);
  const allApprovedSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.includes(id));
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
          <tr>
            <th className="w-10 px-3 py-2">
              <Checkbox
                checked={allApprovedSelected}
                disabled={selectableIds.length === 0}
                aria-label="Select all applications"
                onCheckedChange={(v) => onToggleAll(selectableIds, v === true)}
              />
            </th>
            <th className="px-3 py-2">Student</th>
            <th className="px-3 py-2">Preferred</th>
            <th className="px-3 py-2">Priority</th>
            <th className="px-3 py-2">Submitted</th>
            <th className="px-3 py-2">Year filed</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {apps.map((a) => (
            <tr key={a.id} className="border-t">
              <td className="px-3 py-2">
                <Checkbox
                  checked={selected.includes(a.id)}
                  disabled={a.status === "room_allocated" || a.status === "withdrawn"}
                  aria-label={`Select ${a.students?.first_name ?? "application"}`}
                  onCheckedChange={() => onToggle(a.id)}
                />
              </td>
              <td className="px-3 py-2">

                <button className="font-medium hover:underline" onClick={() => onOpen(a)}>
                  {a.students ? `${a.students.first_name} ${a.students.last_name}` : "Unknown"}
                </button>
                {a.students?.student_number && <p className="text-xs text-muted-foreground">#{a.students.student_number}</p>}
              </td>
              <td className="px-3 py-2 text-muted-foreground">
                {a.accommodations?.name ?? "—"}
                {a.preferred_room_type && <span className="ml-1 text-xs">({a.preferred_room_type})</span>}
              </td>
              <td className="px-3 py-2">{a.priority_score}</td>
              <td className="px-3 py-2 text-muted-foreground">{new Date(a.submitted_at).toLocaleDateString()}</td>
              <td className="px-3 py-2">
                <Badge variant="outline" className="font-normal">{a.academic_year}</Badge>
              </td>
              <td className="px-3 py-2">
                <Badge className={STATUS_META[a.status].badge}>{STATUS_META[a.status].label}</Badge>
              </td>
              <td className="px-3 py-2 text-right">
                <div className="flex items-center justify-end gap-1">
                  <QuickDecision app={a} onMove={(to) => onMove(a, to)} />
                  <ApplicationHistoryButton app={a} />
                  <RowActions app={a} onMove={(to) => onMove(a, to)} onAllocate={() => onAllocate(a)} onOpen={() => onOpen(a)} onRetry={() => onRetry(a)} retrying={retryingId === a.id} />
                </div>
              </td>
            </tr>
          ))}
          {apps.length === 0 && (
            <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No applications for this year.</td></tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}

function TransitionDialog({ app, to, onCancel, onConfirm, submitting }: {
  app: AppRow; to: Status;
  onCancel: () => void;
  onConfirm: (payload: { notes?: string; reason?: string; reasonDetail?: string }) => void;
  submitting: boolean;
}) {
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState<string>("");
  const [reasonDetail, setReasonDetail] = useState("");
  const needsReason = reasonRequired(to);
  const options = needsReason ? REASON_OPTIONS[to] : [];
  const selected = options.find((o) => o.code === reason);
  const detailRequired = reason === "other";
  const invalid = needsReason ? validateReason(to, reason, reasonDetail) : null;
  const s = app.students;
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move to {STATUS_META[to].label}</DialogTitle>
              <DialogDescription className="sr-only">Confirm the status change for this application. A reason may be required, and the applicant is notified.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>{s ? `${s.first_name} ${s.last_name}` : "Application"} · Year {app.academic_year}</p>
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Status changes from <span className="font-medium text-foreground">{STATUS_META[app.status].label}</span> to{" "}
            <span className="font-medium text-foreground">{STATUS_META[to].label}</span>.{" "}
            {to === "approved"
              ? "The applicant is notified and becomes available for room allocation."
              : to === "under_review" && app.status === "approved"
                ? "This reverses the approval — the applicant is notified and can no longer be allocated until re-approved."
                : "The applicant is notified of this change."}
          </p>
          {needsReason && (
            <div className="space-y-2">
              <div>
                <Label>Reason <span className="text-destructive">*</span></Label>
                <Select value={reason} onValueChange={(v) => { setReason(v); }}>
                  <SelectTrigger><SelectValue placeholder="Pick a reason" /></SelectTrigger>
                  <SelectContent>
                    {options.map((o) => (
                      <SelectItem key={o.code} value={o.code}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selected && (
                  <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>
                )}
              </div>
              <div>
                <Label>
                  Explanation {detailRequired ? <span className="text-destructive">*</span> : <span className="text-muted-foreground">(optional)</span>}
                </Label>
                <Textarea
                  value={reasonDetail}
                  onChange={(e) => setReasonDetail(e.target.value.slice(0, 500))}
                  placeholder={detailRequired ? "Describe the reason for this decision…" : "Add specifics the applicant should know…"}
                />
                <p className="mt-1 text-xs text-muted-foreground">{reasonDetail.length}/500 · shared with the applicant in their notification.</p>
              </div>
              {invalid && <p className="text-xs text-destructive">{invalid}</p>}
            </div>
          )}
          <div>
            <Label>Notes (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Additional context…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button
            onClick={() => onConfirm({
              notes,
              reason: needsReason ? reason : undefined,
              reasonDetail: needsReason ? reasonDetail : undefined,
            })}
            disabled={submitting || !!invalid}
          >Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailDialog({ app, onClose }: { app: AppRow; onClose: () => void }) {
  const docsQ = useQuery({
    queryKey: ["application_documents", app.id],
    queryFn: async () => {
      const { data, error } = await (supabase as never as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              order: (c: string, o: { ascending: boolean }) => Promise<{
                data: { id: string; doc_type: string; title: string; storage_path: string }[] | null;
                error: { message: string } | null;
              }>;
            };
          };
        };
      })
        .from("application_documents")
        .select("id, doc_type, title, storage_path")
        .eq("application_id", app.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { preview, previewDialog } = useDocumentPreview();

  const openDoc = (path: string) => {
    preview({ kind: "storage", bucket: "application-documents", path });
  };

  const s = app.students;

  return (
    <>
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{s ? `${s.first_name} ${s.last_name}` : "Application"}</DialogTitle>
              <DialogDescription className="sr-only">Full application details, supporting documents and available status actions for this applicant.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div><Label className="text-xs">Student number</Label><p>{s?.student_number ?? "—"}</p></div>
            <div><Label className="text-xs">Email</Label><p>{s?.email ?? "—"}</p></div>
            <div><Label className="text-xs">Academic year</Label><p>{app.academic_year}</p></div>
            <div><Label className="text-xs">Priority</Label><p>{app.priority_score}</p></div>
            <div><Label className="text-xs">Preferred property</Label><p>{app.accommodations?.name ?? "—"}</p></div>
            <div><Label className="text-xs">Preferred room type</Label><p>{app.preferred_room_type ?? "—"}</p></div>
            <div><Label className="text-xs">Status</Label><Badge className={STATUS_META[app.status].badge}>{STATUS_META[app.status].label}</Badge></div>
            <div>
              <Label className="text-xs">Reason</Label>
              <p>{reasonLabel(app.reason_code) ?? "—"}</p>
              {app.reason_detail && (
                <p className="mt-1 whitespace-pre-wrap rounded border border-dashed p-2 text-xs text-muted-foreground">
                  {app.reason_detail}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 border-t pt-3">
            <div><Label className="text-xs">Course of study</Label><p>{app.course_of_study ?? "—"}</p></div>
            <div><Label className="text-xs">Year of study</Label><p>{app.year_of_study ?? "—"}</p></div>
            <div><Label className="text-xs">Expected completion</Label><p>{app.expected_completion_year ?? "—"}</p></div>
            <div><Label className="text-xs">Funding type</Label><p className="capitalize">{app.funding_type ? app.funding_type.replace(/_/g, " ") : "—"}</p></div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t pt-3">
            <div><Label className="text-xs">Next of kin</Label><p>{app.next_of_kin_name ?? "—"}{app.next_of_kin_relationship ? ` (${app.next_of_kin_relationship})` : ""}</p></div>
            <div><Label className="text-xs">Next of kin contact</Label><p>{[app.next_of_kin_phone, app.next_of_kin_email].filter(Boolean).join(" · ") || "—"}</p></div>
          </div>

          {app.funding_type === "private_bursary" && (
            <div className="grid grid-cols-2 gap-3 border-t pt-3">
              <div><Label className="text-xs">Funder</Label><p>{app.funder_name ?? "—"}</p></div>
              <div><Label className="text-xs">Reference</Label><p>{app.funding_reference ?? "—"}</p></div>
              <div><Label className="text-xs">Bursary contact</Label><p>{app.funding_contact_person ?? "—"}</p></div>
              <div><Label className="text-xs">Contact details</Label><p>{[app.funding_contact_phone, app.funding_contact_email].filter(Boolean).join(" · ") || "—"}</p></div>
              <div><Label className="text-xs">Allowance</Label><p>{app.funding_amount != null ? `R${Number(app.funding_amount).toLocaleString("en-ZA")}` : "—"}</p></div>
            </div>
          )}

          {app.funding_type === "nsfas" && (
            <div className="border-t pt-3">
              <Label className="text-xs">Bursary funder reference</Label><p>{app.funding_reference ?? "—"}</p>
            </div>
          )}

          {app.funding_type === "self" && (
            <div className="grid grid-cols-2 gap-3 border-t pt-3">
              <div><Label className="text-xs">Payer</Label><p>{app.payer_name ?? "—"}{app.payer_relationship ? ` (${app.payer_relationship})` : ""}</p></div>
              <div><Label className="text-xs">Payer ID number</Label><p>{app.payer_id_number ?? "—"}</p></div>
              <div><Label className="text-xs">Payer contact</Label><p>{[app.payer_phone, app.payer_email].filter(Boolean).join(" · ") || "—"}</p></div>
              <div><Label className="text-xs">Employer</Label><p>{app.payer_employer ?? "—"}</p></div>
            </div>
          )}

          <div className="border-t pt-3">
            <Label className="text-xs">Supporting documents</Label>
            <div className="mt-2 space-y-1.5">
              {(docsQ.data ?? []).map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
                  <span className="truncate">
                    <span className="font-medium capitalize">{d.doc_type.replace(/_/g, " ")}</span> · {d.title}
                  </span>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => openDoc(d.storage_path)}>Open</Button>
                </div>
              ))}
              {(docsQ.data ?? []).length === 0 && <p className="text-xs text-muted-foreground">No documents uploaded.</p>}
            </div>
          </div>

          <ApplicationAiVerification applicationId={app.id} />


          {app.screening_notes && (
            <div><Label className="text-xs">Screening notes</Label><p className="rounded bg-muted p-2 text-xs">{app.screening_notes}</p></div>
          )}

          <div className="border-t pt-3">
            <Label className="text-xs">Workflow timeline</Label>
            <ol className="mt-2 space-y-1.5">
              <li className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
                <Badge className={STATUS_META.submitted.badge}>Submitted</Badge>
                <span className="text-muted-foreground">{new Date(app.submitted_at).toLocaleString()}</span>
              </li>
              {STATUS_TIMESTAMP_FIELDS.map(({ status, field }) => {
                const at = app[field] as string | null | undefined;
                if (!at) return null;
                return (
                  <li key={status} className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
                    <Badge className={STATUS_META[status].badge}>{STATUS_META[status].label}</Badge>
                    <span className="text-muted-foreground">{new Date(at).toLocaleString()}</span>
                  </li>
                );
              })}
            </ol>
          </div>


          <div className="border-t pt-3">
            <Label className="text-xs">Audit log — status changes</Label>
            <p className="mb-2 text-xs text-muted-foreground">
              Who changed the status, when, and the reason or notes captured at the time.
            </p>
            <div className="mb-2"><ApplicationStatusSummary applicationId={app.id} /></div>
            <div className="max-h-72 overflow-auto pr-1">
              <ApplicationAuditLog applicationId={app.id} />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    {previewDialog}
    </>
  );
}

type RoomOption = {
  id: string; room_number: string; room_type: string; capacity: number;
  monthly_rate: number; accommodation_id: string;
  accommodations: { name: string; campus_id: string | null } | null;
  active_count: number;
};

function AllocateDialog({ app, onClose }: { app: AppRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [roomId, setRoomId] = useState<string>("");
  const [start, setStart] = useState<string>(new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState<string>(`${app.academic_year}-12-31`);
  const [rate, setRate] = useState<string>("");
  const [bedLabel, setBedLabel] = useState<string>("");

  const roomsQ = useQuery({
    queryKey: ["available_rooms", app.academic_year, start, end],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_number, room_type, capacity, monthly_rate, accommodation_id, accommodations(name, campus_id), allocations!inner(id, status, lease_start, lease_end, bed_label)")
        .in("allocations.status", ["pending", "active"] as never)
        .order("room_number");
      const { data: all, error: e2 } = await supabase
        .from("rooms")
        .select("id, room_number, room_type, capacity, monthly_rate, accommodation_id, accommodations(name, campus_id)")
        .order("room_number");
      if (e2) throw e2;
      const counts = new Map<string, number>();
      const bedsTaken = new Map<string, string[]>();
      (error ? [] : (data ?? [])).forEach((r) => {
        const overlaps = (r as unknown as { allocations: { lease_start: string; lease_end: string; bed_label: string | null }[] }).allocations.filter(
          (a) => a.lease_start <= end && a.lease_end >= start,
        );
        counts.set(r.id, overlaps.length);
        bedsTaken.set(r.id, overlaps.map((a) => a.bed_label).filter((b): b is string => !!b));
      });
      return (all ?? []).map((r) => ({
        ...r,
        active_count: counts.get(r.id) ?? 0,
        beds_taken: bedsTaken.get(r.id) ?? [],
      })) as unknown as (RoomOption & { beds_taken: string[] })[];
    },
  });

  const available = (roomsQ.data ?? []).filter((r) => r.active_count < r.capacity);
  const selected = available.find((r) => r.id === roomId);
  const bedOptions = useMemo(() => {
    if (!selected || selected.capacity <= 1) return [];
    const all = ["A", "B", "C", "D"].slice(0, selected.capacity);
    return all.map((b) => ({ value: b, taken: (selected.beds_taken ?? []).includes(b) }));
  }, [selected]);

  const create = useMutation({
    mutationFn: async () => {
      if (!roomId) throw new Error("Pick a room");
      if (selected && selected.capacity > 1 && !bedLabel) throw new Error("Pick a bed (A/B/…)");
      const monthly = Number(rate || selected?.monthly_rate || 0);
      if (!monthly) throw new Error("Set a monthly rate");
      const bed = selected && selected.capacity > 1 ? bedLabel : null;
      await assertStudentNotDoubleAllocated(app.student_id, start, end, null, { roomId });
      await assertNoDoubleBooking({
        roomId,
        bedLabel: bed,
        leaseStart: start,
        leaseEnd: end,
        studentId: app.student_id,
      });
      const { error } = await supabase.from("allocations").insert({
        student_id: app.student_id,
        room_id: roomId,
        application_id: app.id,
        lease_start: start,
        lease_end: end,
        monthly_rate: monthly,
        status: "active",
        bed_label: bed,
      } as never);
      if (error) throw new Error(friendlyAllocationError(error));
      await notifyRoomAllocated(app.id);
    },
    onSuccess: () => {
      toast.success("Allocation created");
      qc.invalidateQueries({ queryKey: ["applications_pipeline"] });
      qc.invalidateQueries({ queryKey: ["table", "allocations"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Approve & allocate</DialogTitle>
              <DialogDescription className="sr-only">Approve this application and create the lease by choosing a room, bed and lease dates.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Creating a lease for <b>{app.students?.first_name} {app.students?.last_name}</b>.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Lease start</Label>
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <Label>Lease end</Label>
              <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Room</Label>
            <Select value={roomId} onValueChange={setRoomId}>
              <SelectTrigger>
                <SelectValue placeholder={roomsQ.isLoading ? "Loading…" : "Pick an available room"} />
              </SelectTrigger>
              <SelectContent>
                {available.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.accommodations?.name} · Room {r.room_number} ({r.room_type}) — {r.capacity - r.active_count}/{r.capacity} free · R{Number(r.monthly_rate).toLocaleString("en-ZA")}
                  </SelectItem>
                ))}
                {available.length === 0 && <SelectItem value="__none__" disabled>No rooms with capacity for the chosen dates</SelectItem>}
              </SelectContent>
            </Select>
          </div>
          {selected && selected.capacity > 1 && (
            <div>
              <Label>Bed</Label>
              <Select value={bedLabel} onValueChange={setBedLabel}>
                <SelectTrigger>
                  <SelectValue placeholder={`Pick a bed in Room ${selected.room_number} (shared, capacity ${selected.capacity})`} />
                </SelectTrigger>
                <SelectContent>
                  {bedOptions.map((b) => (
                    <SelectItem key={b.value} value={b.value} disabled={b.taken}>
                      Bed {b.value} {b.taken ? "— occupied" : "— available"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">Shared room — the student's bed will be recorded as Room {selected.room_number}-{bedLabel || "?"}.</p>
            </div>
          )}
          <div>
            <Label>Monthly rate (ZAR)</Label>
            <Input
              type="number" step="0.01"
              placeholder={selected ? String(selected.monthly_rate) : "0.00"}
              value={rate} onChange={(e) => setRate(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => create.mutate()} disabled={!roomId || create.isPending}>
            Create allocation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
