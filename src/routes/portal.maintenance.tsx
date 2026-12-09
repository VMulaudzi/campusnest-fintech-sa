import { StampedCameraButton } from "@/components/stamped-camera";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { compressImage } from "@/lib/image-compress";
import { SpeedTestRunner } from "@/components/speed-test-runner";
import { CloseIssueDialog } from "@/components/close-issue-dialog";
import {
  Loader2,
  Plus,
  Wrench,
  Inbox,
  X,
  Home,
  CalendarDays,
  Zap,
  Droplets,
  Flame,
  Sparkles,
  Trash2,
  DoorOpen,
  Refrigerator,
  Hammer,
  Shield,
  HelpCircle,
  Wifi,
} from "lucide-react";
import { z } from "zod";

export const Route = createFileRoute("/portal/maintenance")({
  head: () => ({
    meta: [
      { title: "Maintenance requests — Grow-Link Student Portal" },
      {
        name: "description",
        content: "Log and track maintenance requests for rooms and common areas.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Grow-Link — Maintenance requests" },
      {
        property: "og:description",
        content: "Log and track maintenance requests for your Grow-Link residence.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        property: "og:image",
        content: "https://campusnest-fintech-sa.lovable.app/grow-link-logo.png",
      },
      {
        name: "twitter:image",
        content: "https://campusnest-fintech-sa.lovable.app/grow-link-logo.png",
      },
    ],
  }),
  component: MaintenancePage,
});

type Priority = "low" | "medium" | "high" | "urgent";
type Status =
  | "open"
  | "assigned"
  | "in_progress"
  | "awaiting_parts"
  | "completed"
  | "cancelled"
  | "paid";
type Category =
  | "electrical"
  | "plumbing"
  | "hot_water"
  | "cleaning"
  | "waste"
  | "doors_windows"
  | "appliances"
  | "carpentry"
  | "security"
  | "ict"
  | "other";
type ReporterRole = "student" | "house_rep" | "staff";
type AreaType = "room" | "common_area";

type Request = {
  id: string;
  title: string;
  description: string | null;
  priority: Priority;
  status: Status;
  category: Category;
  area_type: AreaType;
  common_area: string | null;
  reporter_role: ReporterRole;
  reporter_name: string | null;
  reporter_contact: string | null;
  photo_paths: string[];
  quoted_cost: number | null;
  final_cost: number | null;
  completed_at: string | null;
  created_at: string;
  student_id: string | null;
  room: { room_number: string; accommodation: { name: string } | null } | null;
  accommodation: { name: string } | null;
};

const CATEGORIES: {
  value: Category;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}[] = [
  { value: "electrical", label: "Electrical", icon: Zap, hint: "Plugs, light switches, power" },
  { value: "plumbing", label: "Plumbing", icon: Droplets, hint: "Leaks, blocked drains, taps" },
  { value: "hot_water", label: "Hot water", icon: Flame, hint: "Geyser, shower not hot" },
  { value: "cleaning", label: "Cleaning", icon: Sparkles, hint: "Common areas not clean" },
  { value: "waste", label: "Waste & bins", icon: Trash2, hint: "Bins not collected, overflow" },
  {
    value: "doors_windows",
    label: "Doors & windows",
    icon: DoorOpen,
    hint: "Locks, hinges, glass",
  },
  {
    value: "appliances",
    label: "Appliances",
    icon: Refrigerator,
    hint: "Fridge, stove, microwave",
  },
  { value: "carpentry", label: "Carpentry", icon: Hammer, hint: "Furniture, cupboards, shelves" },
  { value: "security", label: "Security", icon: Shield, hint: "Alarm, guards, locks" },
  { value: "ict", label: "ICT", icon: Wifi, hint: "Internet, CCTV, access control, DSTV" },
  { value: "other", label: "Other", icon: HelpCircle, hint: "" },
];

type IctSub = "internet" | "cctv" | "access_control" | "electric_fence" | "dstv" | "other";
const ICT_SUBS: { value: IctSub; label: string }[] = [
  { value: "internet", label: "Internet / WiFi" },
  { value: "cctv", label: "CCTV" },
  { value: "access_control", label: "Access control" },
  { value: "electric_fence", label: "Electric fence" },
  { value: "dstv", label: "DSTV" },
  { value: "other", label: "Other ICT" },
];

const COMMON_AREAS = [
  "Kitchen",
  "Lounge",
  "Bathroom",
  "Laundry",
  "Hallway",
  "Stairwell",
  "Entrance",
  "Garden / outside",
  "Study room",
  "Other",
];

const statusStyles: Record<Status, string> = {
  open: "bg-info-soft text-info border-info-soft",
  assigned: "bg-info-soft text-info border-info-soft",
  in_progress: "bg-warning-soft text-warning border-warning-soft",
  awaiting_parts: "bg-warning-soft text-warning border-warning-soft",
  completed: "bg-success-soft text-success-ink border-success-soft",
  cancelled: "bg-muted text-muted-foreground",
  paid: "bg-success-soft text-success-ink border-success-soft",
};

const priorityStyles: Record<Priority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-info-soft text-info border-info-soft",
  high: "bg-warning-soft text-warning border-warning-soft",
  urgent: "bg-destructive-soft text-destructive-soft-foreground border-destructive/40",
};

const roleLabel: Record<ReporterRole, string> = {
  student: "Student",
  house_rep: "House rep",
  staff: "Staff",
};

const categoryMeta = (c: Category) =>
  CATEGORIES.find((x) => x.value === c) ?? CATEGORIES[CATEGORIES.length - 1];

function MaintenancePage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const meQ = useQuery({
    queryKey: ["portal-me"],
    queryFn: async () => {
      const [{ data: user }, { data: sid }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.rpc("current_student_id"),
      ]);
      return { email: user.user?.email ?? null, studentId: (sid as string | null) ?? null };
    },
  });

  const allocationQ = useQuery({
    enabled: !!meQ.data?.studentId,
    queryKey: ["portal-active-allocation", meQ.data?.studentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocations")
        .select(
          "id, student_id, room_id, lease_start, lease_end, status, room:rooms(id, room_number, accommodation:accommodations(id, name))",
        )
        .eq("student_id", meQ.data!.studentId!)
        .in("status", ["active", "pending"])
        .order("lease_start", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const accommodationsQ = useQuery({
    queryKey: ["portal-accommodations-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const listQ = useQuery({
    // Only this person's own requests. Staff/provider accounts can read their
    // whole building under RLS, which would otherwise surface other residents'
    // requests (and their contact details) on the student portal.
    enabled: !!meQ.data?.studentId,
    queryKey: ["portal-maintenance", meQ.data?.studentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_requests")
        .select(
          "id, title, description, priority, status, category, area_type, common_area, reporter_role, reporter_name, reporter_contact, photo_paths, quoted_cost, final_cost, completed_at, created_at, student_id, room:rooms(room_number, accommodation:accommodations(name)), accommodation:accommodations(name)",
        )
        .eq("student_id", meQ.data!.studentId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Request[];
    },
  });

  // Group by category
  const grouped = useMemo(() => {
    const map = new Map<Category, Request[]>();
    for (const r of listQ.data ?? []) {
      const arr = map.get(r.category) ?? [];
      arr.push(r);
      map.set(r.category, arr);
    }
    return CATEGORIES.map((c) => ({ ...c, items: map.get(c.value) ?? [] })).filter(
      (g) => g.items.length > 0,
    );
  }, [listQ.data]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:flex-wrap sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl flex flex-wrap items-center gap-2">
            <Wrench className="h-5 w-5 shrink-0 text-primary" /> Maintenance
          </h1>
          <p className="text-sm text-muted-foreground">
            Report issues in rooms or common areas. Students, house reps and staff can all submit
            requests.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-1" /> New request
            </Button>
          </DialogTrigger>
          {/* Mount only while open, and remount once the student's details arrive,
              so the form's starting values (student, email, room) are never stale. */}
          {open && (
            <NewRequestDialog
              key={`${meQ.data?.studentId ?? "anon"}-${allocationQ.data?.id ?? "none"}`}
              defaultEmail={meQ.data?.email ?? ""}
              defaultStudentId={meQ.data?.studentId ?? null}
              allocation={allocationQ.data ?? null}
              accommodations={accommodationsQ.data ?? []}
              onDone={() => {
                setOpen(false);
                qc.invalidateQueries({ queryKey: ["portal-maintenance"] });
              }}
            />
          )}
        </Dialog>
      </div>

      {listQ.isLoading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : listQ.error ? (
        <Card>
          <CardContent className="py-8 text-center text-sm space-y-3">
            <p className="font-medium text-destructive">Could not load maintenance requests</p>
            <p className="text-muted-foreground">
              {listQ.error instanceof Error ? listQ.error.message : "Unknown error"}
            </p>
            <Button variant="outline" size="sm" onClick={() => listQ.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : grouped.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
            <Inbox className="h-8 w-8 text-muted-foreground" />
            No maintenance requests yet.
            {meQ.data?.email ? (
              <span className="text-xs">
                Showing requests you reported as{" "}
                <span className="font-medium text-foreground">{meQ.data.email}</span> and requests
                logged for your allocated room.
              </span>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map((g) => (
            <section key={g.value} className="space-y-2">
              <div className="flex items-center gap-2">
                <g.icon className="h-4 w-4 text-primary" />
                <h2 className="font-serif text-lg font-semibold">{g.label}</h2>
                <Badge variant="secondary">{g.items.length}</Badge>
              </div>
              <div className="grid gap-3">
                {g.items.map((r) => (
                  <RequestCard key={r.id} r={r} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <RepResidenceReports />
    </div>
  );
}

function RepResidenceReports() {
  const q = useQuery({
    queryKey: ["portal-maintenance", "rep-residence"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return null;
      const { data: reps } = await supabase
        .from("residence_reps")
        .select("accommodation_id, accommodations(name)")
        .eq("user_id", auth.user.id)
        .eq("active", true);
      if (!reps?.length) return null;
      const ids = reps.map((r) => r.accommodation_id);
      const { data, error } = await supabase
        .from("maintenance_requests")
        .select(
          "id, title, description, priority, status, category, area_type, common_area, reporter_role, reporter_name, reporter_contact, photo_paths, quoted_cost, final_cost, completed_at, created_at, student_id, room:rooms(room_number, accommodation:accommodations(name)), accommodation:accommodations(name)",
        )
        .in("accommodation_id", ids)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return {
        names: reps
          .map((r) => r.accommodations?.name)
          .filter(Boolean)
          .join(", "),
        items: (data ?? []) as Request[],
      };
    },
  });
  if (!q.data) return null;
  return (
    <section className="space-y-2 border-t pt-4">
      <div className="flex items-center gap-2">
        <h2 className="font-serif text-lg font-semibold">Residence reports (student rep)</h2>
        <Badge variant="secondary">{q.data.items.length}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Reports from you and fellow student reps at {q.data.names}. Other residents' reports stay
        private to them.
      </p>
      {q.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reports yet.</p>
      ) : (
        <div className="grid gap-3">
          {q.data.items.map((r) => (
            <RequestCard key={r.id} r={r} canClose={false} />
          ))}
        </div>
      )}
    </section>
  );
}

function RequestCard({ r, canClose = true }: { r: Request; canClose?: boolean }) {
  const [urls, setUrls] = useState<string[] | null>(null);
  const loadUrls = async () => {
    if (urls || !r.photo_paths?.length) return;
    const out: string[] = [];
    for (const p of r.photo_paths) {
      const { data } = await supabase.storage.from("maintenance-photos").createSignedUrl(p, 3600);
      if (data?.signedUrl) out.push(data.signedUrl);
    }
    setUrls(out);
  };

  const location =
    r.area_type === "room"
      ? r.room
        ? `Room ${r.room.room_number}${r.room.accommodation ? ` · ${r.room.accommodation.name}` : ""}`
        : "Room"
      : `${r.common_area ?? "Common area"}${r.accommodation ? ` · ${r.accommodation.name}` : ""}`;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base flex items-center gap-2 flex-wrap">
              {r.title}
              <Badge variant="outline" className={priorityStyles[r.priority]}>
                {r.priority}
              </Badge>
              <Badge variant="outline" className={statusStyles[r.status]}>
                {r.status.replace("_", " ")}
              </Badge>
            </CardTitle>
            <CardDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1">
                <Home className="h-3 w-3" /> {location}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3 w-3" /> {new Date(r.created_at).toLocaleString()}
              </span>
              <span>
                Reported by{" "}
                <span className="font-medium text-foreground">{r.reporter_name ?? "—"}</span> (
                {roleLabel[r.reporter_role]})
              </span>
              {r.completed_at ? (
                <span className="text-success-ink">
                  Completed {new Date(r.completed_at).toLocaleDateString()}
                </span>
              ) : null}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        {r.description ? <p className="text-sm whitespace-pre-wrap">{r.description}</p> : null}
        {r.photo_paths?.length ? (
          <div>
            {!urls ? (
              <Button variant="outline" size="sm" onClick={loadUrls}>
                View {r.photo_paths.length} photo{r.photo_paths.length > 1 ? "s" : ""}
              </Button>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {urls.map((u, i) => (
                  <a key={i} href={u} target="_blank" rel="noreferrer">
                    <img
                      src={u}
                      alt={`Evidence ${i + 1}`}
                      className="aspect-square object-cover w-full rounded border"
                    />
                  </a>
                ))}
              </div>
            )}
          </div>
        ) : null}
        {r.quoted_cost != null || r.final_cost != null ? (
          <div className="text-xs text-muted-foreground flex gap-4">
            {r.quoted_cost != null ? (
              <span>Quoted: R{Number(r.quoted_cost).toFixed(2)}</span>
            ) : null}
            {r.final_cost != null ? <span>Final: R{Number(r.final_cost).toFixed(2)}</span> : null}
          </div>
        ) : null}
        {canClose && !["cancelled", "paid", "completed"].includes(r.status) ? (
          <CloseIssueDialog
            requestId={r.id}
            status={r.status}
            trigger={
              <Button variant="destructive" size="sm" className="h-10 w-full sm:h-8 sm:w-auto">
                <X className="mr-1 h-3.5 w-3.5" />
                Close issue
              </Button>
            }
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

const formSchema = z.object({
  title: z.string().trim().min(3, "Give a short title").max(120),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]),
  category: z.enum([
    "electrical",
    "plumbing",
    "hot_water",
    "cleaning",
    "waste",
    "doors_windows",
    "appliances",
    "carpentry",
    "security",
    "ict",
    "other",
  ]),
  area_type: z.enum(["room", "common_area"]),
  common_area: z.string().trim().max(100).optional(),
  reporter_role: z.enum(["student", "house_rep", "staff"]),
  reporter_name: z.string().trim().min(2, "Enter your name").max(120),
  reporter_contact: z.string().trim().email("Enter a valid email").max(255),
  accommodation_id: z.string().uuid("Choose a building"),
});

type Allocation = {
  id: string;
  student_id: string;
  room_id: string;
  lease_start: string;
  lease_end: string;
  status: string;
  room: {
    id: string;
    room_number: string;
    accommodation: { id: string; name: string } | null;
  } | null;
};

function NewRequestDialog({
  defaultEmail,
  defaultStudentId,
  allocation,
  accommodations,
  onDone,
}: {
  defaultEmail: string;
  defaultStudentId: string | null;
  allocation: Allocation | null;
  accommodations: { id: string; name: string }[];
  onDone: () => void;
}) {
  const [reporterRole, setReporterRole] = useState<ReporterRole>(
    defaultStudentId ? "student" : "house_rep",
  );
  const [reporterName, setReporterName] = useState("");
  const [reporterContact, setReporterContact] = useState(defaultEmail);
  const [accommodationId, setAccommodationId] = useState<string>(
    allocation?.room?.accommodation?.id ?? "",
  );
  const [areaType, setAreaType] = useState<AreaType>("room");
  const [commonArea, setCommonArea] = useState<string>("");
  const [category, setCategory] = useState<Category>("plumbing");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [ictSub, setIctSub] = useState<IctSub | "">("");
  const [apPhoto, setApPhoto] = useState<File | null>(null);
  const isInternet = ictSub === "internet";

  const isStudent = reporterRole === "student";
  const canUseRoom = isStudent && !!allocation?.room && areaType === "room";
  const effectiveAccId =
    isStudent && allocation?.room?.accommodation?.id
      ? allocation.room.accommodation.id
      : accommodationId;

  const testsQ = useQuery({
    enabled: category === "ict" && isInternet && !!effectiveAccId,
    queryKey: ["maintenance-ict-speedtests", effectiveAccId],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return [];
      const since = new Date(Date.now() - 2 * 3600_000).toISOString();
      const { data, error } = await supabase
        .from("internet_speed_tests")
        .select("id, download_mbps, created_at")
        .eq("accommodation_id", effectiveAccId)
        .eq("tested_by", u.user.id)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      return data ?? [];
    },
  });
  const latestTest = testsQ.data?.[0] ?? null;

  const submit = async () => {
    const parsed = formSchema.safeParse({
      title,
      description: description || undefined,
      priority,
      category,
      area_type: areaType,
      common_area: areaType === "common_area" ? commonArea : undefined,
      reporter_role: reporterRole,
      reporter_name: reporterName || (isStudent ? (defaultEmail.split("@")[0] ?? "") : ""),
      reporter_contact: reporterContact,
      accommodation_id: effectiveAccId,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check inputs");
      return;
    }
    if (areaType === "common_area" && !commonArea) {
      toast.error("Choose a common area");
      return;
    }
    if (category === "ict" && !ictSub) {
      toast.error("Choose the ICT issue");
      return;
    }
    if (category === "ict" && isInternet) {
      if (!latestTest) {
        toast.error("Run a speed test first");
        return;
      }
      if (!apPhoto) {
        toast.error("Add a photo of the affected access point");
        return;
      }
    }

    setBusy(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      const folderId =
        isStudent && defaultStudentId ? defaultStudentId : `reporter/${me.user?.id ?? "anon"}`;
      const paths: string[] = [];
      for (const f of files) {
        const compressed = await compressImage(f);
        const ext = compressed.type === "image/webp" ? "webp" : "jpg";
        const path = `${folderId}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("maintenance-photos")
          .upload(path, compressed, { contentType: compressed.type, upsert: false });
        if (upErr) throw upErr;
        paths.push(path);
      }
      let apPath: string | null = null;
      if (category === "ict" && isInternet && apPhoto) {
        const compressed = await compressImage(apPhoto);
        const ext = compressed.type === "image/webp" ? "webp" : "jpg";
        apPath = `${folderId}/ap-${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("maintenance-photos")
          .upload(apPath, compressed, { contentType: compressed.type, upsert: false });
        if (upErr) throw upErr;
        paths.unshift(apPath);
      }

      const { error } = await supabase.from("maintenance_requests").insert({
        accommodation_id: parsed.data.accommodation_id,
        room_id: canUseRoom ? allocation!.room_id : null,
        // Reps are students too: keep their own reports on their record so they can track them.
        student_id: isStudent || reporterRole === "house_rep" ? (defaultStudentId ?? null) : null,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        priority: parsed.data.priority,
        status: "open",
        category: parsed.data.category,
        area_type: parsed.data.area_type,
        common_area: parsed.data.area_type === "common_area" ? commonArea : null,
        reporter_role: parsed.data.reporter_role,
        reporter_name: parsed.data.reporter_name,
        reporter_contact: parsed.data.reporter_contact,
        photo_paths: paths,
        ict_subcategory: category === "ict" ? ictSub || null : null,
        speed_test_id: category === "ict" && isInternet ? (latestTest?.id ?? null) : null,
        ap_photo_path: apPath,
      } as never);
      if (error) throw error;
      toast.success("Maintenance request submitted");
      onDone();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to submit");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>New maintenance request</DialogTitle>
        <DialogDescription>Group your issue by category and tell us where it is.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {/* Reporter */}
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-1">
            <Label>Reporting as</Label>
            <Select value={reporterRole} onValueChange={(v) => setReporterRole(v as ReporterRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="student" disabled={!defaultStudentId}>
                  Student
                </SelectItem>
                <SelectItem value="house_rep">House rep</SelectItem>
                <SelectItem value="staff">Staff</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-1">
            <Label htmlFor="rn">Your name</Label>
            <Input
              id="rn"
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              placeholder="Full name"
            />
          </div>
          <div className="sm:col-span-1">
            <Label htmlFor="rc">Contact email</Label>
            <Input
              id="rc"
              type="email"
              value={reporterContact}
              onChange={(e) => setReporterContact(e.target.value)}
            />
          </div>
        </div>

        {/* Location */}
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Building</Label>
            {isStudent && allocation?.room?.accommodation ? (
              <Input value={allocation.room.accommodation.name} readOnly disabled />
            ) : (
              <Select value={accommodationId} onValueChange={setAccommodationId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select building" />
                </SelectTrigger>
                <SelectContent>
                  {accommodations.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div>
            <Label>Area</Label>
            <Select value={areaType} onValueChange={(v) => setAreaType(v as AreaType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="room" disabled={!(isStudent && allocation?.room)}>
                  {isStudent && allocation?.room
                    ? `My room (${allocation.room.room_number})`
                    : "My room (no active allocation)"}
                </SelectItem>
                <SelectItem value="common_area">Common area</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {areaType === "common_area" ? (
          <div>
            <Label>Which common area?</Label>
            <Select value={commonArea} onValueChange={setCommonArea}>
              <SelectTrigger>
                <SelectValue placeholder="Choose an area" />
              </SelectTrigger>
              <SelectContent>
                {COMMON_AREAS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {/* Category */}
        <div>
          <Label>Category</Label>
          <div className="mt-1 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CATEGORIES.map((c) => {
              const active = c.value === category;
              const Icon = c.icon;
              return (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  className={`flex items-start gap-2 rounded-md border p-2 text-left text-xs transition ${active ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                >
                  <Icon
                    className={`h-4 w-4 mt-0.5 ${active ? "text-primary" : "text-muted-foreground"}`}
                  />
                  <div>
                    <div className="font-medium text-foreground">{c.label}</div>
                    {c.hint ? <div className="text-muted-foreground">{c.hint}</div> : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {category === "ict" ? (
          <div>
            <Label>ICT issue</Label>
            <Select value={ictSub} onValueChange={(v) => setIctSub(v as IctSub)}>
              <SelectTrigger>
                <SelectValue placeholder="Choose the ICT issue" />
              </SelectTrigger>
              <SelectContent>
                {ICT_SUBS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {/* Details */}
        <div>
          <Label htmlFor="mt">Title</Label>
          <Input
            id="mt"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Kitchen sink blocked"
            maxLength={120}
          />
        </div>
        <div>
          <Label htmlFor="md">Description</Label>
          <Textarea
            id="md"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="When it started, any details the technician should know"
            maxLength={2000}
          />
        </div>
        <div>
          <Label>Priority</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as Priority)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Low — no rush</SelectItem>
              <SelectItem value="medium">Medium — normal</SelectItem>
              <SelectItem value="high">High — affects daily use</SelectItem>
              <SelectItem value="urgent">Urgent — safety / no water / no power</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {category === "ict" && isInternet ? (
          <div className="space-y-3 rounded-md border p-3">
            <div>
              <Label>1. Run a speed test</Label>
              <p className="text-xs text-muted-foreground">
                Run it where the problem is. Your latest test is attached to this report.
              </p>
            </div>
            {effectiveAccId ? (
              <SpeedTestRunner
                accommodationId={effectiveAccId}
                roomId={canUseRoom ? allocation!.room_id : null}
                buildingLabel={
                  accommodations.find((a) => a.id === effectiveAccId)?.name ??
                  allocation?.room?.accommodation?.name ??
                  "Residence"
                }
                testerRole={isStudent ? "student" : "staff"}
                onSaved={() => void testsQ.refetch()}
              />
            ) : (
              <p className="text-xs text-destructive">Choose a building first.</p>
            )}
            {latestTest ? (
              <p className="text-xs text-success-ink">
                Attached: {latestTest.download_mbps} Mbps down ·{" "}
                {new Date(latestTest.created_at).toLocaleString("en-ZA", {
                  timeZone: "Africa/Johannesburg",
                })}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                No speed test in the last 2 hours yet.
              </p>
            )}
            <div>
              <Label>2. Photo of the affected access point (AP)</Label>
              <div className="mt-1">
                <StampedCameraButton
                  context="Wi-Fi access point"
                  accommodationId={effectiveAccId || null}
                  label={apPhoto ? "Retake photo" : "Take photo"}
                  onCapture={(f) => setApPhoto(f[0] ?? null)}
                />
              </div>
              {apPhoto ? (
                <img
                  src={URL.createObjectURL(apPhoto)}
                  alt="Access point"
                  className="mt-2 h-20 w-20 rounded border object-cover"
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Photos */}
        <div>
          <Label>Photos (optional)</Label>
          <div className="mt-1 flex flex-wrap gap-2">
            {files.map((f, i) => (
              <div key={i} className="relative">
                <img
                  src={URL.createObjectURL(f)}
                  alt=""
                  className="h-16 w-16 object-cover rounded border"
                />
                <button
                  type="button"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  className="absolute -top-1 -right-1 bg-background border rounded-full p-0.5"
                  aria-label="Remove"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {files.length < 6 && (
              <StampedCameraButton
                multiple
                context="Maintenance"
                accommodationId={effectiveAccId || null}
                className="h-16"
                label="Photo"
                onCapture={(chosen) => setFiles((prev) => [...prev, ...chosen].slice(0, 6))}
              />
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Up to 6 photos, taken live and stamped with location, date, time and device.
          </p>
        </div>
      </div>
      <DialogFooter>
        <Button onClick={submit} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
          Submit request
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// Prevent unused import lint if categoryMeta ends up unused after refactors
void categoryMeta;
