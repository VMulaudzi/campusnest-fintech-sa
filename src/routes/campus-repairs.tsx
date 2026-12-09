import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Hammer,
  LogOut,
  PackageSearch,
  Play,
  Send,
  Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { mustChangePassword } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ZONE_BY_TYPE, PRIORITIES, type ZoneType } from "@/lib/campus-maintenance-models";
import {
  OTHER_ITEM,
  REPORT_ZONES,
  itemsForZone,
  jobUpdateProblem,
  reportProblem,
  requestStage,
  type JobStatus,
} from "@/lib/campus-staff-repairs";

export const Route = createFileRoute("/campus-repairs")({
  head: () => ({
    meta: [
      { title: "Campus repairs for university staff — Grow-Link" },
      {
        name: "description",
        content:
          "University staff report repairs in staff accommodation, offices and across campus, follow progress and hear when the job is done. Maintenance teams close their allocated jobs here.",
      },
      { property: "og:title", content: "Campus repairs for university staff — Grow-Link" },
      {
        property: "og:description",
        content:
          "Report a campus repair, follow it, and get feedback when maintenance closes the job.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CampusRepairsPage,
});

type Issue = {
  id: string;
  title: string;
  description: string | null;
  zone_type: string;
  item_code: string;
  status: string;
  priority: string;
  team_id: string | null;
  assigned_to: string | null;
  response_notes: string | null;
  location_detail: string | null;
  facility_id: string | null;
  created_at: string;
  resolved_at: string | null;
  reported_by: string | null;
  cost: number | null;
};
const ISSUE_COLS =
  "id, title, description, zone_type, item_code, status, priority, team_id, assigned_to, response_notes, location_detail, facility_id, created_at, resolved_at, reported_by, cost";
const db = supabase;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const zoneLabel = (z: string) => ZONE_BY_TYPE[z as ZoneType]?.label ?? z;
const TONE: Record<string, string> = {
  muted: "border-border bg-muted text-muted-foreground",
  progress: "border-primary/30 bg-primary/10 text-primary",
  warning: "border-warning/30 bg-warning-soft text-warning-soft-foreground",
  done: "border-success-ink/30 bg-success-soft text-success-soft-foreground",
};

function CampusRepairsPage() {
  const hydrated = useHydrated();
  const me = useQuery({
    queryKey: ["campus-repairs-me"],
    enabled: hydrated,
    queryFn: async () => (await supabase.auth.getUser()).data.user ?? null,
  });
  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-4xl">
        {!hydrated || me.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : me.data ? (
          <Workspace userId={me.data.id} />
        ) : (
          <SignIn onSignedIn={() => void me.refetch()} />
        )}
      </div>
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    setFormError(null);
    const { error } = await signInWithPasswordUnblocked(
      String(fd.get("email") ?? "").trim(),
      String(fd.get("password")),
    );
    setLoading(false);
    if (error) return setFormError(error.message);
    if (await mustChangePassword()) return window.location.assign("/change-password");
    onSignedIn();
  };
  return (
    <Card className="mx-auto max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Wrench className="h-6 w-6 text-primary" />
        </div>
        <CardTitle className="text-xl">Campus repairs</CardTitle>
        <CardDescription>
          For university staff: report a problem in staff accommodation, your office or anywhere on
          campus, and follow it until it's fixed. Maintenance teams close their jobs here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Work email</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </div>
          {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <div className="mt-4 space-y-1 text-center text-sm text-muted-foreground">
          <p>
            <Link to="/reset-password" className="text-primary underline underline-offset-2">
              Forgot your password?
            </Link>
          </p>
          <p>
            Student? Report residence problems in your{" "}
            <Link to="/portal" className="text-primary underline underline-offset-2">
              student portal
            </Link>
            .
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function Workspace({ userId }: { userId: string }) {
  const data = useQuery({
    queryKey: ["campus-repairs", userId],
    queryFn: async () => {
      const [asg, fac, mine, teams, notes] = await Promise.all([
        db
          .from("staff_university_assignments")
          .select("university_id, departments")
          .eq("user_id", userId)
          .maybeSingle(),
        db.from("campus_facilities").select("id, name, facility_type").order("name"),
        db
          .from("campus_maintenance_issues")
          .select(ISSUE_COLS)
          .eq("reported_by", userId)
          .order("created_at", { ascending: false })
          .limit(100),
        db
          .from("campus_maintenance_teams")
          .select("id, name, trade")
          .contains("member_ids", [userId])
          .order("name"),
        db
          .from("notifications")
          .select("id, title, body, created_at, read_at, event_type")
          .eq("user_id", userId)
          .in("event_type", [
            "campus_issue_closed",
            "campus_issue_assigned",
            "campus_issue_closed_manager",
          ])
          .order("created_at", { ascending: false })
          .limit(8),
      ]);
      const teamIds = ((teams.data ?? []) as { id: string }[]).map((t) => t.id);
      const jobs = teamIds.length
        ? await db
            .from("campus_maintenance_issues")
            .select(ISSUE_COLS)
            .in("team_id", teamIds)
            .order("created_at", { ascending: false })
            .limit(200)
        : { data: [] };
      const uni = asg.data?.university_id
        ? await db
            .from("universities")
            .select("name")
            .eq("id", asg.data.university_id)
            .maybeSingle()
        : { data: null };
      return {
        assignment: asg.data as { university_id: string; departments: string[] } | null,
        universityName: (uni.data?.name as string | undefined) ?? null,
        facilities: (fac.data ?? []) as { id: string; name: string; facility_type: string }[],
        mine: (mine.data ?? []) as Issue[],
        teams: (teams.data ?? []) as { id: string; name: string; trade: string | null }[],
        jobs: (jobs.data ?? []) as Issue[],
        notices: (notes.data ?? []) as {
          id: string;
          title: string;
          body: string | null;
          created_at: string;
          read_at: string | null;
        }[],
      };
    },
  });
  const signOut = async () => {
    await supabase.auth.signOut();
    window.location.assign("/campus-repairs");
  };

  if (data.isLoading) return <Skeleton className="h-96 w-full" />;
  if (data.error)
    return (
      <p className="text-sm text-destructive">
        Could not load your repairs: {(data.error as Error).message}
      </p>
    );
  const d = data.data!;
  if (!d.assignment) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <CardHeader>
          <CardTitle>This page is for university staff</CardTitle>
          <CardDescription>
            Your login isn't linked to a university yet. Ask your facilities office to add you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={signOut}>
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Button>
        </CardContent>
      </Card>
    );
  }
  const openJobs = d.jobs.filter((j) => j.status !== "resolved").length;
  const facName = (id: string | null) => d.facilities.find((f) => f.id === id)?.name ?? null;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
            {d.universityName ?? "University"} · Campus maintenance
          </p>
          <h1 className="font-serif text-3xl">Campus repairs</h1>
          <p className="text-sm text-muted-foreground">
            Report a problem, follow it, and hear back when it's fixed.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={signOut}>
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </Button>
      </header>

      {d.notices.length > 0 && (
        <Card className="shadow-soft">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" />
              Latest updates
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.notices.slice(0, 4).map((n) => (
              <div key={n.id} className="rounded-lg border p-3">
                <p className="text-sm font-semibold">{n.title}</p>
                {n.body && <p className="text-xs text-muted-foreground">{n.body}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">{day(n.created_at)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue={d.teams.length > 0 ? "jobs" : "report"}>
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="report">
            <Send className="mr-1.5 h-4 w-4" />
            Report a repair
          </TabsTrigger>
          <TabsTrigger value="mine">
            <ClipboardList className="mr-1.5 h-4 w-4" />
            My requests ({d.mine.length})
          </TabsTrigger>
          {d.teams.length > 0 && (
            <TabsTrigger value="jobs">
              <Hammer className="mr-1.5 h-4 w-4" />
              Team jobs ({openJobs} open)
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="report">
          <ReportForm facilities={d.facilities} onDone={() => void data.refetch()} />
        </TabsContent>
        <TabsContent value="mine" className="space-y-3">
          {d.mine.length === 0 ? (
            <p className="text-sm text-muted-foreground">You haven't reported anything yet.</p>
          ) : (
            d.mine.map((i) => <RequestCard key={i.id} i={i} facility={facName(i.facility_id)} />)
          )}
        </TabsContent>
        {d.teams.length > 0 && (
          <TabsContent value="jobs" className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Jobs allocated to {d.teams.map((t) => t.name).join(", ")}. Closing a job tells the
              person who reported it and the facilities manager what was done.
            </p>
            {d.jobs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No jobs for your team.</p>
            ) : (
              d.jobs.map((j) => (
                <JobCard
                  key={j.id}
                  j={j}
                  facility={facName(j.facility_id)}
                  onChanged={() => void data.refetch()}
                />
              ))
            )}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function ReportForm({
  facilities,
  onDone,
}: {
  facilities: { id: string; name: string; facility_type: string }[];
  onDone: () => void;
}) {
  const [zone, setZone] = useState<string>("staff_accommodation");
  const [facilityId, setFacilityId] = useState<string>("none");
  const [itemCode, setItemCode] = useState<string>("");
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<string>("medium");
  const items = useMemo(() => itemsForZone(zone), [zone]);
  const zoneFacilities = facilities.filter((f) => f.facility_type === zone);
  const qc = useQueryClient();
  const send = useMutation({
    mutationFn: async () => {
      const problem = reportProblem({ zone, itemCode, title, locationDetail: where });
      if (problem) throw new Error(problem);
      const item = items.find((i) => i.code === itemCode);
      const { error } = await db.rpc("report_campus_issue", {
        _zone_type: zone,
        _item_code: itemCode,
        _title: itemCode === OTHER_ITEM ? title.trim() : title.trim() || item?.label || "Repair",
        _description: description.trim() || null,
        _facility_id: facilityId === "none" ? null : facilityId,
        _location_detail: where.trim(),
        _priority: priority,
        _trade: item?.trade ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Repair reported. The maintenance team has been told.");
      setItemCode("");
      setTitle("");
      setWhere("");
      setDescription("");
      setPriority("medium");
      void qc.invalidateQueries({ queryKey: ["campus-repairs"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle className="text-base">Report a repair</CardTitle>
        <CardDescription>
          Staff accommodation, offices, lecture halls, grounds — anywhere on campus. Student
          residences are reported in the student portal.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label>Where is the problem?</Label>
            <Select
              value={zone}
              onValueChange={(v) => {
                setZone(v);
                setItemCode("");
                setFacilityId("none");
              }}
            >
              <SelectTrigger aria-label="Where is the problem?">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPORT_ZONES.map((z) => (
                  <SelectItem key={z.type} value={z.type}>
                    {z.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Building</Label>
            <Select value={facilityId} onValueChange={setFacilityId}>
              <SelectTrigger aria-label="Building">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not listed / not sure</SelectItem>
                {zoneFacilities.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>What is wrong?</Label>
            <Select value={itemCode} onValueChange={setItemCode}>
              <SelectTrigger aria-label="What is wrong?">
                <SelectValue placeholder="Choose the problem" />
              </SelectTrigger>
              <SelectContent>
                {items.map((i) => (
                  <SelectItem key={i.code} value={i.code}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="where">Exact spot</Label>
            <Input
              id="where"
              value={where}
              onChange={(e) => setWhere(e.target.value)}
              placeholder="e.g. House 4, Office B204, north entrance"
              maxLength={200}
            />
          </div>
          {itemCode === OTHER_ITEM && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="title">Short description</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="e.g. Window won't close"
              />
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="details">More detail (optional)</Label>
            <Textarea
              id="details"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="When did it start? Is it dangerous?"
            />
          </div>
          <div className="space-y-1.5">
            <Label>How urgent?</Label>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger aria-label="How urgent?">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p} className="capitalize">
                    {p === "urgent"
                      ? "Urgent — unsafe or no service"
                      : p[0]!.toUpperCase() + p.slice(1)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end sm:justify-end">
            <Button type="submit" disabled={send.isPending}>
              <Send className="mr-2 h-4 w-4" />
              {send.isPending ? "Sending…" : "Send to maintenance"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function IssueHeader({
  i,
  facility,
  forTeam = false,
}: {
  i: Issue;
  facility: string | null;
  forTeam?: boolean;
}) {
  const s = requestStage(i);
  const stage =
    forTeam && s.label === "With the maintenance team"
      ? { ...s, label: "Allocated to your team" }
      : s;
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="font-semibold">{i.title}</p>
        <p className="text-xs text-muted-foreground">
          {zoneLabel(i.zone_type)}
          {facility ? ` · ${facility}` : ""}
          {i.location_detail ? ` · ${i.location_detail}` : ""} · reported {day(i.created_at)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {(i.priority === "urgent" || i.priority === "high") && (
          <Badge variant="destructive" className="capitalize">
            {i.priority}
          </Badge>
        )}
        <Badge variant="outline" className={TONE[stage.tone]}>
          {stage.label}
        </Badge>
      </div>
    </div>
  );
}

function RequestCard({ i, facility }: { i: Issue; facility: string | null }) {
  return (
    <Card className="shadow-soft">
      <CardContent className="space-y-2 p-4">
        <IssueHeader i={i} facility={facility} />
        {i.assigned_to && i.status !== "resolved" && (
          <p className="text-xs text-muted-foreground">Allocated to {i.assigned_to}</p>
        )}
        {i.status === "resolved" && (
          <p className="flex items-start gap-2 rounded-lg bg-success-soft p-2.5 text-sm text-success-soft-foreground">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Fixed{i.resolved_at ? ` on ${day(i.resolved_at)}` : ""}
              {i.assigned_to ? ` by ${i.assigned_to}` : ""}. {i.response_notes ?? ""}
            </span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function JobCard({
  j,
  facility,
  onChanged,
}: {
  j: Issue;
  facility: string | null;
  onChanged: () => void;
}) {
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState("");
  const [cost, setCost] = useState("");
  const update = useMutation({
    mutationFn: async ({
      status,
      note: n,
      cost: c,
    }: {
      status: JobStatus;
      note: string;
      cost: string;
    }) => {
      const problem = jobUpdateProblem(j.status, status, n, c);
      if (problem) throw new Error(problem);
      const { error } = await db.rpc("update_campus_job", {
        _issue_id: j.id,
        _status: status,
        _note: n.trim() || null,
        _cost: c.trim() ? Number(c) : null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_, v) => {
      toast.success(
        v.status === "resolved"
          ? "Job closed. The reporter and facilities manager have been told."
          : "Job updated.",
      );
      setClosing(false);
      setNote("");
      setCost("");
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const done = j.status === "resolved";
  return (
    <Card className="shadow-soft">
      <CardContent className="space-y-3 p-4">
        <IssueHeader i={j} facility={facility} forTeam />
        {j.description && <p className="text-sm text-muted-foreground">{j.description}</p>}
        {done ? (
          <p className="text-sm text-success-soft-foreground">
            <CheckCircle2 className="mr-1 inline h-4 w-4" />
            Closed{j.resolved_at ? ` ${day(j.resolved_at)}` : ""}: {j.response_notes}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {j.status !== "in_progress" && (
              <Button
                size="sm"
                variant="outline"
                disabled={update.isPending}
                onClick={() => update.mutate({ status: "in_progress", note: "", cost: "" })}
              >
                <Play className="mr-1.5 h-4 w-4" />
                Start work
              </Button>
            )}
            {j.status !== "awaiting_parts" && (
              <Button
                size="sm"
                variant="outline"
                disabled={update.isPending}
                onClick={() => update.mutate({ status: "awaiting_parts", note: "", cost: "" })}
              >
                <PackageSearch className="mr-1.5 h-4 w-4" />
                Waiting for parts
              </Button>
            )}
            <Button size="sm" onClick={() => setClosing(true)}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Close job
            </Button>
          </div>
        )}
      </CardContent>
      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close job: {j.title}</DialogTitle>
            <DialogDescription>
              Say what was done. The person who reported it and the facilities manager will get this
              note.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`note-${j.id}`}>What was done</Label>
              <Textarea
                id={`note-${j.id}`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="e.g. Replaced geyser element and thermostat; hot water restored."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`cost-${j.id}`}>Cost in rand (optional)</Label>
              <Input
                id={`cost-${j.id}`}
                inputMode="decimal"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(false)}>
              Cancel
            </Button>
            <Button
              disabled={update.isPending}
              onClick={() => update.mutate({ status: "resolved", note, cost })}
            >
              {update.isPending ? "Closing…" : "Close and send feedback"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
