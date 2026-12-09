import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Download, Plus, Printer, Sparkles, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
  TRADES,
  PRIORITIES,
  findItem,
  groupReport,
  inspectionStatus,
  saToday,
  type CampusIssue,
  type RoutingRule,
  type ZoneType,
  type InspectionStatus,
} from "@/lib/campus-maintenance-models";

const db = supabase;
const label = (s: string) => s.replace(/_/g, " ");
const rand = (n: number) => `R ${Math.round(n).toLocaleString("en-ZA")}`;
const ANY = "__any";

export type Facility = {
  id: string;
  name: string;
  facility_type: string;
  location_note: string | null;
};
export type Team = {
  id: string;
  name: string;
  trade: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  member_ids: string[];
  active: boolean;
};

export function useCampusTeams(universityId: string) {
  return useQuery({
    queryKey: ["campus-teams", universityId],
    enabled: !!universityId,
    queryFn: async () => {
      const { data, error } = await db
        .from("campus_maintenance_teams")
        .select("*")
        .eq("university_id", universityId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Team[];
    },
  });
}
export function useRoutingRules(universityId: string) {
  return useQuery({
    queryKey: ["campus-rules", universityId],
    enabled: !!universityId,
    queryFn: async () => {
      const { data, error } = await db
        .from("campus_assignment_rules")
        .select("*")
        .eq("university_id", universityId)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as RoutingRule[];
    },
  });
}

// ----------------------------------------------------------------- Teams & routing
export function TeamsAndRouting({
  universityId,
  facilities,
}: {
  universityId: string;
  facilities: Facility[];
}) {
  const qc = useQueryClient();
  const teams = useCampusTeams(universityId);
  const rules = useRoutingRules(universityId);
  const staff = useQuery({
    queryKey: ["uni-staff", universityId],
    queryFn: async () => {
      const { data, error } = await db.rpc("list_university_staff", {
        _university_id: universityId,
      });
      if (error) throw error;
      return (data ?? []) as { user_id: string; full_name: string | null; email: string | null }[];
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["campus-teams", universityId] });
    qc.invalidateQueries({ queryKey: ["campus-rules", universityId] });
  };
  const [team, setTeam] = useState({ name: "", trade: ANY, contact_email: "", contact_phone: "" });
  const [members, setMembers] = useState<string[]>([]);
  const addTeam = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("campus_maintenance_teams").insert({
        university_id: universityId,
        name: team.name.trim(),
        trade: team.trade === ANY ? null : team.trade,
        contact_email: team.contact_email || null,
        contact_phone: team.contact_phone || null,
        member_ids: members,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Team added");
      setTeam({ name: "", trade: ANY, contact_email: "", contact_phone: "" });
      setMembers([]);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [rule, setRule] = useState({
    team_id: "",
    facility_id: ANY,
    zone_type: ANY,
    trade: ANY,
    item_code: ANY,
  });
  const addRule = useMutation({
    mutationFn: async () => {
      const n = (v: string) => (v === ANY ? null : v);
      const { error } = await db.from("campus_assignment_rules").insert({
        university_id: universityId,
        team_id: rule.team_id,
        facility_id: n(rule.facility_id),
        zone_type: n(rule.zone_type),
        trade: n(rule.trade),
        item_code: n(rule.item_code),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Routing rule added");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (v: {
      table: "campus_maintenance_teams" | "campus_assignment_rules";
      id: string;
    }) => {
      const { error } = await db.from(v.table).delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const teamName = (id: string) => teams.data?.find((t) => t.id === id)?.name ?? "—";
  const staffName = (id: string) => {
    const s = staff.data?.find((x) => x.user_id === id);
    return s?.full_name || s?.email || "Staff member";
  };
  const itemsForZone =
    rule.zone_type === ANY
      ? ZONES.flatMap((z) => z.items)
      : ZONE_BY_TYPE[rule.zone_type as ZoneType].items;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Maintenance teams</CardTitle>
          <CardDescription>
            Your in-house teams. Members get an in-app notice when a request is routed to their
            team.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-4">
            <Input
              placeholder="Team name e.g. Plumbing team"
              value={team.name}
              onChange={(e) => setTeam({ ...team, name: e.target.value })}
            />
            <Select value={team.trade} onValueChange={(v) => setTeam({ ...team, trade: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any trade</SelectItem>
                {TRADES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {label(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder="Contact email"
              value={team.contact_email}
              onChange={(e) => setTeam({ ...team, contact_email: e.target.value })}
            />
            <Input
              placeholder="Contact phone"
              value={team.contact_phone}
              onChange={(e) => setTeam({ ...team, contact_phone: e.target.value })}
            />
          </div>
          <div>
            <Label>Members (your university's staff)</Label>
            <div className="mt-2 flex flex-wrap gap-3">
              {(staff.data ?? []).length === 0 && (
                <span className="text-sm text-muted-foreground">No staff accounts linked yet.</span>
              )}
              {(staff.data ?? []).map((s) => (
                <label key={s.user_id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={members.includes(s.user_id)}
                    onCheckedChange={(c) =>
                      setMembers(
                        c ? [...members, s.user_id] : members.filter((m) => m !== s.user_id),
                      )
                    }
                  />
                  {s.full_name || s.email}
                </label>
              ))}
            </div>
          </div>
          <Button
            onClick={() => addTeam.mutate()}
            disabled={!team.name.trim() || addTeam.isPending}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add team
          </Button>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Team</TableHead>
                  <TableHead>Trade</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Members</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(teams.data ?? []).map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    <TableCell>{t.trade ? label(t.trade) : "Any"}</TableCell>
                    <TableCell className="text-sm">
                      {[t.contact_email, t.contact_phone].filter(Boolean).join(" · ") || "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {t.member_ids.map(staffName).join(", ") || "—"}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Remove team"
                        onClick={() => del.mutate({ table: "campus_maintenance_teams", id: t.id })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Routing rules</CardTitle>
          <CardDescription>
            Send requests to a team by building, area type, trade or exact issue. The most specific
            rule wins: exact issue, then building, then area type, then trade.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-5">
            <Select value={rule.team_id} onValueChange={(v) => setRule({ ...rule, team_id: v })}>
              <SelectTrigger>
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                {(teams.data ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={rule.facility_id}
              onValueChange={(v) => setRule({ ...rule, facility_id: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any building</SelectItem>
                {facilities.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={rule.zone_type}
              onValueChange={(v) => setRule({ ...rule, zone_type: v, item_code: ANY })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any area type</SelectItem>
                {ZONES.map((z) => (
                  <SelectItem key={z.type} value={z.type}>
                    {z.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={rule.trade} onValueChange={(v) => setRule({ ...rule, trade: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any trade</SelectItem>
                {TRADES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {label(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={rule.item_code}
              onValueChange={(v) => setRule({ ...rule, item_code: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any issue</SelectItem>
                {itemsForZone.map((i) => (
                  <SelectItem key={i.code} value={i.code}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => addRule.mutate()} disabled={!rule.team_id || addRule.isPending}>
            <Plus className="mr-2 h-4 w-4" />
            Add rule
          </Button>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Team</TableHead>
                  <TableHead>Building</TableHead>
                  <TableHead>Area type</TableHead>
                  <TableHead>Trade</TableHead>
                  <TableHead>Issue</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(rules.data ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{teamName(r.team_id)}</TableCell>
                    <TableCell>
                      {r.facility_id
                        ? (facilities.find((f) => f.id === r.facility_id)?.name ?? "—")
                        : "Any"}
                    </TableCell>
                    <TableCell>
                      {r.zone_type ? ZONE_BY_TYPE[r.zone_type as ZoneType]?.label : "Any"}
                    </TableCell>
                    <TableCell>{r.trade ? label(r.trade) : "Any"}</TableCell>
                    <TableCell>
                      {r.item_code ? (findItem(r.item_code)?.label ?? r.item_code) : "Any"}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Remove rule"
                        onClick={() => del.mutate({ table: "campus_assignment_rules", id: r.id })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ----------------------------------------------------------------- Inspections
type Schedule = {
  id: string;
  facility_id: string | null;
  zone_type: string;
  task: string;
  equipment: string | null;
  every_days: number;
  next_due: string;
  last_done_at: string | null;
  team_id: string | null;
  active: boolean;
};
const STATUS_LABEL: Record<InspectionStatus, string> = {
  overdue: "Overdue",
  due_today: "Due today",
  due_soon: "Due soon",
  scheduled: "Scheduled",
};

export function Inspections({
  universityId,
  facilities,
  onIssueLogged,
}: {
  universityId: string;
  facilities: Facility[];
  onIssueLogged: () => void;
}) {
  const qc = useQueryClient();
  const teams = useCampusTeams(universityId);
  const schedules = useQuery({
    queryKey: ["campus-inspections", universityId],
    queryFn: async () => {
      const { data, error } = await db
        .from("campus_inspection_schedules")
        .select("*")
        .eq("university_id", universityId)
        .eq("active", true)
        .order("next_due");
      if (error) throw error;
      return (data ?? []) as Schedule[];
    },
  });
  const logs = useQuery({
    queryKey: ["campus-inspection-logs", universityId],
    queryFn: async () => {
      const { data, error } = await db
        .from("campus_inspection_logs")
        .select("id, schedule_id, done_on, outcome, notes")
        .eq("university_id", universityId)
        .order("done_on", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as {
        id: string;
        schedule_id: string;
        done_on: string;
        outcome: string;
        notes: string | null;
      }[];
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["campus-inspections", universityId] });
    qc.invalidateQueries({ queryKey: ["campus-inspection-logs", universityId] });
  };
  const today = saToday();
  const [filter, setFilter] = useState<"all" | InspectionStatus>("all");
  const [done, setDone] = useState<Schedule | null>(null);
  const rows = (schedules.data ?? []).map((s) => ({
    ...s,
    st: inspectionStatus(s.next_due, today),
  }));
  const shown = rows.filter((r) => filter === "all" || r.st.status === filter);
  const count = (s: InspectionStatus) => rows.filter((r) => r.st.status === s).length;
  const monthStart = today.slice(0, 8) + "01";
  const doneThisMonth = (logs.data ?? []).filter((l) => l.done_on >= monthStart).length;
  const facName = (id: string | null) =>
    facilities.find((f) => f.id === id)?.name ?? "All of this area type";
  const teamName = (id: string | null) => teams.data?.find((t) => t.id === id)?.name ?? "All staff";

  const [form, setForm] = useState({
    facility_id: "",
    task: "",
    equipment: "",
    every_days: "30",
    next_due: today,
    team_id: ANY,
  });
  const fac = facilities.find((f) => f.id === form.facility_id);
  const add = useMutation({
    mutationFn: async () => {
      if (!fac) throw new Error("Choose a building or area");
      const { error } = await db.from("campus_inspection_schedules").insert({
        university_id: universityId,
        facility_id: fac.id,
        zone_type: fac.facility_type,
        task: form.task.trim(),
        equipment: form.equipment || null,
        every_days: Number(form.every_days),
        next_due: form.next_due,
        team_id: form.team_id === ANY ? null : form.team_id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Inspection scheduled");
      setForm({ ...form, task: "", equipment: "" });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const recommended = useMutation({
    mutationFn: async () => {
      const existing = new Set((schedules.data ?? []).map((s) => `${s.facility_id}|${s.task}`));
      const rowsToAdd = facilities.flatMap((f) =>
        (ZONE_BY_TYPE[f.facility_type as ZoneType]?.preventive ?? [])
          .filter((p) => !existing.has(`${f.id}|${p.task}`))
          .map((p) => ({
            university_id: universityId,
            facility_id: f.id,
            zone_type: f.facility_type,
            task: p.task,
            every_days: p.everyDays,
            next_due: today,
          })),
      );
      if (!rowsToAdd.length) return 0;
      const { error } = await db.from("campus_inspection_schedules").insert(rowsToAdd);
      if (error) throw error;
      return rowsToAdd.length;
    },
    onSuccess: (n) => {
      toast.success(
        n ? `${n} recommended inspections added` : "All recommended inspections already scheduled",
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const stop = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db
        .from("campus_inspection_schedules")
        .update({ active: false })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <MiniStat title="Overdue" value={count("overdue")} warn />
        <MiniStat title="Due today" value={count("due_today")} warn />
        <MiniStat title="Due in 7 days" value={count("due_soon")} />
        <MiniStat title="Done this month" value={doneThisMonth} />
      </div>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Inspection schedule</CardTitle>
            <CardDescription>
              Reminders go to the responsible team at 07:00 when an inspection is due within 3 days
              or overdue.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {(Object.keys(STATUS_LABEL) as InspectionStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              onClick={() => recommended.mutate()}
              disabled={recommended.isPending || !facilities.length}
            >
              <Sparkles className="mr-2 h-4 w-4" />
              Add recommended
            </Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No inspections here. Use “Add recommended” or schedule one below.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Inspection</TableHead>
                  <TableHead>Where</TableHead>
                  <TableHead>Every</TableHead>
                  <TableHead>Next due</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Last done</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-medium">{s.task}</div>
                      {s.equipment && (
                        <div className="text-xs text-muted-foreground">{s.equipment}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {facName(s.facility_id)}
                      <div className="text-xs text-muted-foreground">
                        {ZONE_BY_TYPE[s.zone_type as ZoneType]?.label}
                      </div>
                    </TableCell>
                    <TableCell>{s.every_days} days</TableCell>
                    <TableCell>
                      <div>{new Date(s.next_due).toLocaleDateString("en-ZA")}</div>
                      <Badge
                        variant={
                          s.st.status === "overdue" || s.st.status === "due_today"
                            ? "destructive"
                            : s.st.status === "due_soon"
                              ? "default"
                              : "secondary"
                        }
                      >
                        {s.st.status === "overdue"
                          ? `${s.st.days} day(s) overdue`
                          : STATUS_LABEL[s.st.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>{teamName(s.team_id)}</TableCell>
                    <TableCell>
                      {s.last_done_at ? new Date(s.last_done_at).toLocaleDateString("en-ZA") : "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Button size="sm" onClick={() => setDone(s)}>
                        <CheckCircle2 className="mr-1 h-4 w-4" />
                        Mark done
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Stop schedule"
                        onClick={() => stop.mutate(s.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Schedule an inspection</CardTitle>
          <CardDescription>
            For an area or a specific piece of equipment (lift, generator, fume cupboard, fire
            extinguishers…).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          <div>
            <Label>Building / area</Label>
            <Select
              value={form.facility_id}
              onValueChange={(v) => setForm({ ...form, facility_id: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {facilities.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fac && (
              <div className="mt-1 flex flex-wrap gap-1">
                {(ZONE_BY_TYPE[fac.facility_type as ZoneType]?.preventive ?? []).map((p) => (
                  <Button
                    key={p.task}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() =>
                      setForm({ ...form, task: p.task, every_days: String(p.everyDays) })
                    }
                  >
                    {p.task}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div>
            <Label>Inspection</Label>
            <Input
              value={form.task}
              onChange={(e) => setForm({ ...form, task: e.target.value })}
              placeholder="e.g. Lift service"
            />
          </div>
          <div>
            <Label>Equipment (optional)</Label>
            <Input
              value={form.equipment}
              onChange={(e) => setForm({ ...form, equipment: e.target.value })}
              placeholder="e.g. Lift 2, serial ABC123"
            />
          </div>
          <div>
            <Label>Every (days)</Label>
            <Input
              type="number"
              min={1}
              value={form.every_days}
              onChange={(e) => setForm({ ...form, every_days: e.target.value })}
            />
          </div>
          <div>
            <Label>First due</Label>
            <Input
              type="date"
              value={form.next_due}
              onChange={(e) => setForm({ ...form, next_due: e.target.value })}
            />
          </div>
          <div>
            <Label>Responsible team</Label>
            <Select value={form.team_id} onValueChange={(v) => setForm({ ...form, team_id: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>All staff</SelectItem>
                {(teams.data ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-3">
            <Button
              onClick={() => add.mutate()}
              disabled={
                !form.facility_id ||
                !form.task.trim() ||
                Number(form.every_days) < 1 ||
                add.isPending
              }
            >
              <Plus className="mr-2 h-4 w-4" />
              Schedule
            </Button>
          </div>
        </CardContent>
      </Card>
      {done && (
        <InspectionDoneDialog
          universityId={universityId}
          schedule={done}
          onClose={() => setDone(null)}
          onDone={() => {
            refresh();
            onIssueLogged();
          }}
        />
      )}
    </div>
  );
}

function InspectionDoneDialog({
  universityId,
  schedule,
  onClose,
  onDone,
}: {
  universityId: string;
  schedule: Schedule;
  onClose: () => void;
  onDone: () => void;
}) {
  const [outcome, setOutcome] = useState<"pass" | "issues_found">("pass");
  const [notes, setNotes] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [priority, setPriority] = useState("medium");
  const items = ZONE_BY_TYPE[schedule.zone_type as ZoneType]?.items ?? [];
  const save = useMutation({
    mutationFn: async () => {
      let issueId: string | null = null;
      if (outcome === "issues_found" && itemCode) {
        const item = findItem(itemCode)!;
        const { data, error } = await db
          .from("campus_maintenance_issues")
          .insert({
            university_id: universityId,
            facility_id: schedule.facility_id,
            zone_type: schedule.zone_type,
            item_code: itemCode,
            title: item.label,
            trade: item.trade,
            priority,
            source: "inspection",
            description: `Found during inspection: ${schedule.task}${schedule.equipment ? ` (${schedule.equipment})` : ""}${notes ? ` — ${notes}` : ""}`,
          })
          .select("id")
          .single();
        if (error) throw error;
        issueId = data.id;
      }
      const { error } = await db.from("campus_inspection_logs").insert({
        schedule_id: schedule.id,
        university_id: universityId,
        outcome,
        notes: notes || null,
        issue_id: issueId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Inspection recorded — next one scheduled");
      onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{schedule.task}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label>Result</Label>
            <Select value={outcome} onValueChange={(v) => setOutcome(v as typeof outcome)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pass">All in order</SelectItem>
                <SelectItem value="issues_found">Problem found</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {outcome === "issues_found" && (
            <>
              <div>
                <Label>Log a maintenance request for</Label>
                <Select value={itemCode} onValueChange={setItemCode}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose the fault (optional)" />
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
            </>
          )}
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            Record inspection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MiniStat({ title, value, warn }: { title: string; value: number; warn?: boolean }) {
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

// ----------------------------------------------------------------- Reports
type ReportIssue = CampusIssue & { team_id?: string | null };

export function MaintenanceReports({
  issues,
  facilities,
  teams,
  universityName,
}: {
  issues: ReportIssue[];
  facilities: Facility[];
  teams: Team[];
  universityName?: string;
}) {
  const [period, setPeriod] = useState("90");
  const from = period === "all" ? 0 : Date.now() - Number(period) * 86_400_000;
  const scoped = useMemo(
    () => issues.filter((i) => new Date(i.created_at).getTime() >= from),
    [issues, from],
  );
  const byBuilding = useMemo(
    () =>
      groupReport(
        scoped,
        (i) => i.facility_id ?? "-",
        (k) => facilities.find((f) => f.id === k)?.name ?? "No building set",
      ),
    [scoped, facilities],
  );
  const byArea = useMemo(
    () =>
      groupReport(
        scoped,
        (i) => i.zone_type,
        (k) => ZONE_BY_TYPE[k as ZoneType]?.label ?? k,
      ),
    [scoped],
  );
  const byTeam = useMemo(
    () =>
      groupReport(
        scoped,
        (i) => i.team_id ?? "-",
        (k) => teams.find((t) => t.id === k)?.name ?? "Not routed",
      ),
    [scoped, teams],
  );
  const totals = groupReport(
    scoped,
    () => "all",
    () => "All",
  )[0];

  const csv = () => {
    const head = [
      "Group",
      "Name",
      "Total",
      "Open",
      "Overdue",
      "Resolved",
      "Avg repair hours",
      "Median repair hours",
      "Cost (R)",
    ];
    const lines = [
      head,
      ...(
        [
          ["Building", byBuilding],
          ["Area", byArea],
          ["Team", byTeam],
        ] as const
      ).flatMap(([g, rows]) =>
        rows.map((r) => [
          g,
          r.label,
          r.total,
          r.open,
          r.overdue,
          r.resolved,
          r.avgRepairHours ?? "",
          r.medianRepairHours ?? "",
          r.cost,
        ]),
      ),
    ];
    const blob = new Blob(
      [lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")],
      { type: "text/csv" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `campus-maintenance-report-${saToday()}.csv`;
    a.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground">
          {universityName ? `${universityName} · ` : ""}Institutional buildings & staff
          accommodation · “Overdue” = open past the fault’s target repair time
        </div>
        <div className="flex gap-2 print:hidden">
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
              <SelectItem value="365">Last 12 months</SelectItem>
              <SelectItem value="all">All time</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={csv}>
            <Download className="mr-2 h-4 w-4" />
            CSV
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <MiniStat title="Requests" value={totals?.total ?? 0} />
        <MiniStat title="Open" value={totals?.open ?? 0} />
        <MiniStat title="Overdue" value={totals?.overdue ?? 0} warn />
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Avg repair time</div>
            <div className="text-2xl font-semibold">
              {totals?.avgRepairHours != null ? `${totals.avgRepairHours} h` : "—"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Maintenance cost</div>
            <div className="text-2xl font-semibold">{rand(totals?.cost ?? 0)}</div>
          </CardContent>
        </Card>
      </div>
      <ReportTable title="By building" rows={byBuilding} />
      <ReportTable title="By area type" rows={byArea} />
      <ReportTable title="By team" rows={byTeam} />
    </div>
  );
}

function ReportTable({ title, rows }: { title: string; rows: ReturnType<typeof groupReport> }) {
  const max = Math.max(1, ...rows.map((r) => r.cost));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No requests in this period.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Open</TableHead>
                <TableHead>Overdue</TableHead>
                <TableHead>Resolved</TableHead>
                <TableHead>Avg repair</TableHead>
                <TableHead>Median repair</TableHead>
                <TableHead className="min-w-40">Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="font-medium">{r.label}</TableCell>
                  <TableCell>{r.total}</TableCell>
                  <TableCell>{r.open}</TableCell>
                  <TableCell className={r.overdue ? "font-medium text-destructive" : ""}>
                    {r.overdue}
                  </TableCell>
                  <TableCell>{r.resolved}</TableCell>
                  <TableCell>{r.avgRepairHours != null ? `${r.avgRepairHours} h` : "—"}</TableCell>
                  <TableCell>
                    {r.medianRepairHours != null ? `${r.medianRepairHours} h` : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-2 rounded bg-primary/70"
                        style={{ width: `${(r.cost / max) * 80}px` }}
                      />
                      {rand(r.cost)}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
