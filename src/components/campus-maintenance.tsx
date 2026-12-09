import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Loader2, Plus, Repeat, Wrench } from "lucide-react";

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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ZONES,
  ZONE_BY_TYPE,
  ISSUE_STATUSES,
  PRIORITIES,
  findItem,
  isOverSla,
  repeatAlerts,
  forecastFailures,
  zoneStats,
  topItems,
  routeTeam,
  type ZoneType,
  type CampusIssue,
} from "@/lib/campus-maintenance-models";
import {
  Inspections,
  MaintenanceReports,
  TeamsAndRouting,
  useCampusTeams,
  useRoutingRules,
  type Team,
} from "@/components/campus-maintenance-extras";

const db = supabase;
const label = (s: string) => s.replace(/_/g, " ");
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA") : "—");

type Facility = { id: string; name: string; facility_type: string; location_note: string | null };
type Issue = CampusIssue & {
  team_id: string | null;
  trade: string | null;
  title: string;
  description: string | null;
  assigned_to: string | null;
  response_notes: string | null;
  location_detail?: string | null;
  source?: string | null;
};

export function CampusMaintenance({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const facilities = useQuery({
    queryKey: ["campus-facilities", universityId],
    enabled: !!universityId,
    queryFn: async () => {
      const { data, error } = await db
        .from("campus_facilities")
        .select("*")
        .eq("university_id", universityId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Facility[];
    },
  });
  const issues = useQuery({
    queryKey: ["campus-issues", universityId],
    enabled: !!universityId,
    queryFn: async () => {
      const { data, error } = await db
        .from("campus_maintenance_issues")
        .select("*")
        .eq("university_id", universityId)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as Issue[];
    },
  });
  const teams = useCampusTeams(universityId);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["campus-issues", universityId] });
    qc.invalidateQueries({ queryKey: ["campus-facilities", universityId] });
  };
  const facName = (id: string | null) => facilities.data?.find((f) => f.id === id)?.name ?? "—";
  const list = issues.data ?? [];
  const open = list.filter((i) => i.status !== "resolved");

  if (!universityId) return null;
  if (issues.isLoading)
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Institutional buildings and staff accommodation — offices, admin blocks, lecture halls,
        libraries, laboratories, ablutions, parking, grounds and staff housing. Student residences
        stay with Student Housing. Residence and student housing maintenance stays under Issues
        &amp; trends.
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat title="Open issues" value={open.length} />
        <Stat title="Past target time" value={open.filter((i) => isOverSla(i)).length} warn />
        <Stat title="Repeat problems" value={repeatAlerts(list).length} warn />
        <Stat title="Resolved" value={list.length - open.length} />
      </div>
      <Tabs defaultValue="queue">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="queue">Response queue</TabsTrigger>
          <TabsTrigger value="log">Log issue</TabsTrigger>
          <TabsTrigger value="inspections">Inspections</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="predict">Predictions & trends</TabsTrigger>
          <TabsTrigger value="teams">Teams & routing</TabsTrigger>
          <TabsTrigger value="facilities">Buildings & areas</TabsTrigger>
        </TabsList>
        <TabsContent value="queue" className="mt-4">
          <Queue issues={list} facName={facName} teams={teams.data ?? []} onChange={refresh} />
        </TabsContent>
        <TabsContent value="log" className="mt-4">
          <LogIssue
            universityId={universityId}
            facilities={facilities.data ?? []}
            onDone={refresh}
          />
        </TabsContent>
        <TabsContent value="inspections" className="mt-4">
          <Inspections
            universityId={universityId}
            facilities={facilities.data ?? []}
            onIssueLogged={refresh}
          />
        </TabsContent>
        <TabsContent value="reports" className="mt-4">
          <MaintenanceReports
            issues={list}
            facilities={facilities.data ?? []}
            teams={teams.data ?? []}
          />
        </TabsContent>
        <TabsContent value="teams" className="mt-4">
          <TeamsAndRouting universityId={universityId} facilities={facilities.data ?? []} />
        </TabsContent>
        <TabsContent value="predict" className="mt-4">
          <Predictions issues={list} facName={facName} />
        </TabsContent>
        <TabsContent value="facilities" className="mt-4">
          <Facilities
            universityId={universityId}
            facilities={facilities.data ?? []}
            issues={list}
            onDone={refresh}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ title, value, warn }: { title: string; value: number; warn?: boolean }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{title}</div>
        <div className={`text-2xl font-semibold ${warn && value > 0 ? "text-destructive" : ""}`}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function Queue({
  issues,
  facName,
  teams,
  onChange,
}: {
  issues: Issue[];
  facName: (id: string | null) => string;
  teams: Team[];
  onChange: () => void;
}) {
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name;
  const [zone, setZone] = useState("all");
  const [status, setStatus] = useState("active");
  const [editing, setEditing] = useState<Issue | null>(null);
  const rows = issues.filter(
    (i) =>
      (zone === "all" || i.zone_type === zone) &&
      (status === "all" || (status === "active" ? i.status !== "resolved" : i.status === status)),
  );
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Response queue</CardTitle>
          <CardDescription>Assign, update and close campus maintenance issues.</CardDescription>
        </div>
        <div className="flex gap-2">
          <Select value={zone} onValueChange={setZone}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All areas</SelectItem>
              {ZONES.map((z) => (
                <SelectItem key={z.type} value={z.type}>
                  {z.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Not resolved</SelectItem>
              <SelectItem value="all">All</SelectItem>
              {ISSUE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {label(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No issues match.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Issue</TableHead>
                <TableHead>Where</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Team / assigned</TableHead>
                <TableHead>Logged</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>
                    <div className="font-medium">{i.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {findItem(i.item_code)?.trade ?? ""}
                      {i.source === "staff_report" ? " · reported by staff" : ""}
                    </div>
                  </TableCell>
                  <TableCell>
                    {facName(i.facility_id)}
                    <div className="text-xs text-muted-foreground">
                      {ZONE_BY_TYPE[i.zone_type as ZoneType]?.label}
                      {i.location_detail ? ` · ${i.location_detail}` : ""}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        i.priority === "urgent" || i.priority === "high"
                          ? "destructive"
                          : "secondary"
                      }
                    >
                      {i.priority}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{label(i.status)}</Badge>
                    {isOverSla(i) && (
                      <Badge variant="destructive" className="ml-1">
                        late
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {teamName(i.team_id) ?? "Not routed"}
                    {i.assigned_to && i.assigned_to !== teamName(i.team_id) && (
                      <div className="text-xs text-muted-foreground">{i.assigned_to}</div>
                    )}
                  </TableCell>
                  <TableCell>{fmt(i.created_at)}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="outline" onClick={() => setEditing(i)}>
                      Respond
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {editing && (
        <RespondDialog
          issue={editing}
          teams={teams}
          onClose={() => setEditing(null)}
          onDone={onChange}
        />
      )}
    </Card>
  );
}

function RespondDialog({
  issue,
  teams,
  onClose,
  onDone,
}: {
  issue: Issue;
  teams: Team[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [status, setStatus] = useState(issue.status);
  const [teamId, setTeamId] = useState(issue.team_id ?? "none");
  const [assigned, setAssigned] = useState(issue.assigned_to ?? "");
  const [notes, setNotes] = useState(issue.response_notes ?? "");
  const [cost, setCost] = useState(issue.cost?.toString() ?? "");
  const item = findItem(issue.item_code);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db
        .from("campus_maintenance_issues")
        .update({
          status,
          assigned_to: assigned || null,
          team_id: teamId === "none" ? null : teamId,
          response_notes: notes || null,
          cost: cost ? Number(cost) : null,
        })
        .eq("id", issue.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Issue updated");
      onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{issue.title}</DialogTitle>
        </DialogHeader>
        {issue.description && <p className="text-sm text-muted-foreground">{issue.description}</p>}
        {item && (
          <p className="text-xs text-muted-foreground">
            Target repair time {item.slaHours} h · trade {item.trade}
            {item.parts ? ` · likely parts: ${item.parts.join(", ")}` : ""}
          </p>
        )}
        <div className="grid gap-3">
          <div>
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ISSUE_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {label(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Team</Label>
            <Select value={teamId} onValueChange={setTeamId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No team</SelectItem>
                {teams.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Assigned to (artisan or contractor)</Label>
            <Input value={assigned} onChange={(e) => setAssigned(e.target.value)} />
          </div>
          <div>
            <Label>Response notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div>
            <Label>Cost (R)</Label>
            <Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LogIssue({
  universityId,
  facilities,
  onDone,
}: {
  universityId: string;
  facilities: Facility[];
  onDone: () => void;
}) {
  const [zone, setZone] = useState<ZoneType>("ablution");
  const [facility, setFacility] = useState("");
  const [code, setCode] = useState("");
  const [priority, setPriority] = useState("medium");
  const [desc, setDesc] = useState("");
  const z = ZONE_BY_TYPE[zone];
  const teams = useCampusTeams(universityId);
  const rules = useRoutingRules(universityId);
  const chosen = findItem(code);
  const routedTo = chosen
    ? routeTeam(
        rules.data ?? [],
        { facility_id: facility || null, zone_type: zone, trade: chosen.trade, item_code: code },
        new Set((teams.data ?? []).filter((t) => t.active).map((t) => t.id)),
      )
    : null;
  const routedName = teams.data?.find((t) => t.id === routedTo)?.name;
  const zoneFacilities = facilities.filter((f) => f.facility_type === zone);
  const submit = useMutation({
    mutationFn: async () => {
      const item = findItem(code);
      if (!item) throw new Error("Pick the item that failed");
      const { error } = await db.from("campus_maintenance_issues").insert({
        university_id: universityId,
        facility_id: facility || null,
        zone_type: zone,
        item_code: code,
        title: item.label,
        trade: item.trade,
        description: desc || null,
        priority,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Issue logged");
      setCode("");
      setDesc("");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Log a maintenance issue</CardTitle>
        <CardDescription>
          Pick the area, then the common failure — it sets the trade, target time and likely parts.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <div>
          <Label>Area type</Label>
          <Select
            value={zone}
            onValueChange={(v) => {
              setZone(v as ZoneType);
              setCode("");
              setFacility("");
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ZONES.map((x) => (
                <SelectItem key={x.type} value={x.type}>
                  {x.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Building / area</Label>
          <Select value={facility} onValueChange={setFacility}>
            <SelectTrigger>
              <SelectValue
                placeholder={zoneFacilities.length ? "Choose" : "Add one under Buildings & areas"}
              />
            </SelectTrigger>
            <SelectContent>
              {zoneFacilities.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="md:col-span-2">
          <Label>What failed?</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {z.items.map((it) => (
              <Button
                key={it.code}
                type="button"
                size="sm"
                variant={code === it.code ? "default" : "outline"}
                onClick={() => setCode(it.code)}
              >
                {it.label}
              </Button>
            ))}
          </div>
        </div>
        <div>
          <Label>Priority</Label>
          <Select value={priority} onValueChange={setPriority}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="md:col-span-2">
          <Label>Details</Label>
          <Textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="e.g. Ground floor men's, second cubicle"
          />
        </div>
        {chosen && (
          <p className="md:col-span-2 text-sm text-muted-foreground">
            Goes to:{" "}
            <span className="font-medium text-foreground">
              {routedName ?? "no team yet — set one up under Teams & routing"}
            </span>{" "}
            · target repair time {chosen.slaHours} h
          </p>
        )}
        <div className="md:col-span-2">
          <Button onClick={() => submit.mutate()} disabled={submit.isPending || !code}>
            <Plus className="mr-2 h-4 w-4" />
            Log issue
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Predictions({
  issues,
  facName,
}: {
  issues: Issue[];
  facName: (id: string | null) => string;
}) {
  const stats = useMemo(() => zoneStats(issues), [issues]);
  const repeats = useMemo(() => repeatAlerts(issues), [issues]);
  const forecast = useMemo(() => forecastFailures(issues).slice(0, 12), [issues]);
  const tops = useMemo(() => topItems(issues), [issues]);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>By area</CardTitle>
          <CardDescription>Volume, speed and cost per area type.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {stats.length === 0 ? (
            <p className="text-sm text-muted-foreground">No issues yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Area</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Open</TableHead>
                  <TableHead>Late</TableHead>
                  <TableHead>Avg hours to fix</TableHead>
                  <TableHead>Most common</TableHead>
                  <TableHead>Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.map((s) => (
                  <TableRow key={s.zone}>
                    <TableCell className="font-medium">{s.label}</TableCell>
                    <TableCell>{s.total}</TableCell>
                    <TableCell>{s.open}</TableCell>
                    <TableCell className={s.overSla ? "text-destructive" : ""}>
                      {s.overSla}
                    </TableCell>
                    <TableCell>{s.avgHoursToResolve ?? "—"}</TableCell>
                    <TableCell>{s.topItem}</TableCell>
                    <TableCell>R {s.cost.toLocaleString("en-ZA")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Repeat className="h-4 w-4" />
            Repeat problems
          </CardTitle>
          <CardDescription>
            Same failure 3+ times in 90 days — likely needs replacement, not repair.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {repeats.length === 0 ? (
            <p className="text-sm text-muted-foreground">None.</p>
          ) : (
            repeats.map((r) => (
              <div
                key={`${r.facility_id}${r.item_code}`}
                className="flex items-center justify-between rounded-md border p-2 text-sm"
              >
                <span>
                  <AlertTriangle className="mr-1 inline h-4 w-4 text-destructive" />
                  {findItem(r.item_code)?.label} · {facName(r.facility_id)}
                </span>
                <Badge variant="destructive">{r.count}×</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wrench className="h-4 w-4" />
            Most common items
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {tops.map((t) => (
            <div key={t.code} className="flex justify-between text-sm">
              <span>{t.label}</span>
              <span className="font-medium">{t.count}</span>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4" />
            Expected next failures
          </CardTitle>
          <CardDescription>
            Based on how often each item has failed at that location (or the typical lifespan when
            there is one report).
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {forecast.length === 0 ? (
            <p className="text-sm text-muted-foreground">Log issues to build predictions.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Where</TableHead>
                  <TableHead>Reports</TableHead>
                  <TableHead>Every ~days</TableHead>
                  <TableHead>Expected</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forecast.map((f, idx) => (
                  <TableRow key={idx}>
                    <TableCell>{f.label}</TableCell>
                    <TableCell>{ZONE_BY_TYPE[f.zone].label}</TableCell>
                    <TableCell>{f.history}</TableCell>
                    <TableCell>{f.intervalDays}</TableCell>
                    <TableCell>
                      <Badge variant={f.dueInDays <= 14 ? "destructive" : "secondary"}>
                        {f.dueInDays <= 0 ? "due now" : `in ${f.dueInDays} days`}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Preventive schedule</CardTitle>
          <CardDescription>Recommended routine checks per area type.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ZONES.map((z) => (
            <div key={z.type} className="rounded-md border p-3 text-sm">
              <div className="font-medium">{z.label}</div>
              {z.preventive.map((p) => (
                <div key={p.task} className="text-muted-foreground">
                  {p.task} · every {p.everyDays} days
                </div>
              ))}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function Facilities({
  universityId,
  facilities,
  issues,
  onDone,
}: {
  universityId: string;
  facilities: Facility[];
  issues: Issue[];
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<ZoneType>("office");
  const [loc, setLoc] = useState("");
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("campus_facilities").insert({
        university_id: universityId,
        name,
        facility_type: type,
        location_note: loc || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Added");
      setName("");
      setLoc("");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Buildings & areas</CardTitle>
        <CardDescription>
          Institutional buildings and areas: offices, admin blocks, lecture halls, libraries,
          laboratories, ablutions, parking, gardens, staff accommodation and more. No student
          residences.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 md:grid-cols-4">
          <Input
            placeholder="Name e.g. Admin Block B"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select value={type} onValueChange={(v) => setType(v as ZoneType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ZONES.map((z) => (
                <SelectItem key={z.type} value={z.type}>
                  {z.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="Location (optional)"
            value={loc}
            onChange={(e) => setLoc(e.target.value)}
          />
          <Button onClick={() => add.mutate()} disabled={!name || add.isPending}>
            <Plus className="mr-2 h-4 w-4" />
            Add
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Open issues</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {facilities.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="font-medium">{f.name}</TableCell>
                <TableCell>
                  {ZONE_BY_TYPE[f.facility_type as ZoneType]?.label ?? f.facility_type}
                </TableCell>
                <TableCell>{f.location_note ?? "—"}</TableCell>
                <TableCell>
                  {issues.filter((i) => i.facility_id === f.id && i.status !== "resolved").length}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
