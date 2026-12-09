import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, MapPin, Phone, Save, ShieldAlert, Siren } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import uAlertLogo from "@/assets/u-alert-logo.webp.asset.json";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SecurityAlertTimeline } from "@/components/security-alert-timeline";
import {
  COMPANY_STATUS_LABEL,
  STAFF_STATUS_LABEL,
  alertTypeLabel,
  companyAcceptOverdue,
  etaClock,
  type CompanyStatus,
  isActiveAlert,
  mapLink,
  minutesAgo,
  needsNote,
  parseAlertStatus,
  saTime,
  staffNextStatuses,
  telHref,
  type AlertStatus,
} from "@/lib/security-alerts";
import type { QueryData } from "@supabase/supabase-js";

export const Route = createFileRoute("/admin/emergency-alerts")({
  validateSearch: (search: Record<string, unknown>): { b?: string } => ({
    b: typeof search["b"] === "string" && search["b"] ? search["b"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Emergency alerts — Grow-Link" },
      {
        name: "description",
        content:
          "See and respond to students' emergency button alerts, with room and location, and set each residence's security number.",
      },
      { property: "og:title", content: "Emergency alerts — Grow-Link" },
      {
        property: "og:description",
        content:
          "See and respond to students' emergency button alerts, with room and location, and set each residence's security number.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityAlertsPage,
});

const ALL = "all";
const NONE = "none";
const securityAlertsQuery = () =>
  supabase
    .from("security_alerts")
    .select(
      "*, accommodations(name, security_phone), rooms(room_number), students(first_name, last_name, phone, student_number), security_companies(name, control_room_phone)",
    );
type RawSecurityAlertRow = QueryData<ReturnType<typeof securityAlertsQuery>>[number];
type SecurityAlertRow = Omit<RawSecurityAlertRow, "status"> & { status: AlertStatus };
const ACTION_LABEL: Partial<Record<AlertStatus, string>> = {
  acknowledged: "I'm responding",
  resolved: "Resolve",
  false_alarm: "False alarm",
};

function SecurityAlertsPage() {
  const { b } = Route.useSearch();
  const qc = useQueryClient();
  const [acc, setAcc] = useState<string>(b ?? ALL);
  useEffect(() => {
    if (b) setAcc(b);
  }, [b]);
  const residences = useQuery({
    queryKey: ["maint-acc-options"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_maintenance_accommodation_options");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const alerts = useQuery({
    queryKey: ["security-alerts", acc],
    queryFn: async () => {
      let q = securityAlertsQuery().order("created_at", { ascending: false }).limit(200);
      if (acc !== ALL) q = q.eq("accommodation_id", acc);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map((alert) => ({
        ...alert,
        status: parseAlertStatus(alert.status),
      }));
    },
    refetchInterval: 10000,
  });
  const [acting, setActing] = useState<{ alert: SecurityAlertRow; next: AlertStatus } | null>(null);
  const [note, setNote] = useState("");

  const respond = async (alert: SecurityAlertRow, next: AlertStatus, n: string | null) => {
    const { error } = await supabase.rpc("respond_security_alert", {
      _alert_id: alert.id,
      _status: next,
      _note: n,
    });
    if (error) return toast.error(error.message);
    toast.success(
      next === "acknowledged" ? "The student has been told help is on the way" : "Alert closed",
    );
    setActing(null);
    setNote("");
    void qc.invalidateQueries({ queryKey: ["security-alerts"] });
  };

  const active = (alerts.data ?? []).filter((a) => isActiveAlert(a.status));
  const closed = (alerts.data ?? []).filter((a) => !isActiveAlert(a.status));

  return (
    <div className="space-y-4">
      <div>
        <img src={uAlertLogo.url} alt="U-Alert" className="mb-2 h-9 w-auto" />
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
          <ShieldAlert className="h-6 w-6 text-destructive" /> Emergency alerts
        </h1>
        <p className="text-sm text-muted-foreground">
          When a student holds the emergency button, the alert appears here and on your
          notifications straight away, and goes to the security company your residence chose below
          (if it has a control-room login). Each card shows exactly who was alerted and how they
          responded. This page refreshes every 10 seconds.
        </p>
      </div>

      <div className="max-w-sm">
        <Label>Residence</Label>
        <Select value={acc} onValueChange={setAcc}>
          <SelectTrigger>
            <SelectValue placeholder="All residences" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All residences</SelectItem>
            {(residences.data ?? []).map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card className={active.length ? "border-destructive" : undefined}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Siren
              className={active.length ? "h-5 w-5 animate-pulse text-destructive" : "h-5 w-5"}
            />
            {active.length
              ? `${active.length} active alert${active.length > 1 ? "s" : ""}`
              : "No active alerts"}
          </CardTitle>
          {!active.length && <CardDescription>All clear right now.</CardDescription>}
        </CardHeader>
        {active.length > 0 && (
          <CardContent className="space-y-3">
            {active.map((a) => (
              <AlertRow
                key={a.id}
                a={a}
                onAct={(next) =>
                  needsNote(next) ? setActing({ alert: a, next }) : respond(a, next, null)
                }
              />
            ))}
          </CardContent>
        )}
      </Card>

      {acc !== ALL && <SecurityCompanyCard accId={acc} />}
      {acc !== ALL && <SecurityPhoneCard accId={acc} />}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {alerts.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {!alerts.isLoading && !closed.length && (
            <p className="text-sm text-muted-foreground">No closed alerts yet.</p>
          )}
          {closed.map((a) => (
            <AlertRow key={a.id} a={a} />
          ))}
        </CardContent>
      </Card>

      <Dialog
        open={!!acting}
        onOpenChange={(o) => {
          if (!o) {
            setActing(null);
            setNote("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {acting?.next === "false_alarm" ? "Mark as false alarm" : "Resolve alert"}
            </DialogTitle>
            <DialogDescription>Say what happened. The student sees this note.</DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Guard attended, intruder left, SAPS case opened"
          />
          <DialogFooter>
            <Button
              disabled={!note.trim()}
              onClick={() => acting && respond(acting.alert, acting.next, note.trim())}
            >
              <CheckCircle2 className="mr-1 h-4 w-4" /> Close alert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AlertRow({ a, onAct }: { a: SecurityAlertRow; onAct?: (next: AlertStatus) => void }) {
  const status = a.status as AlertStatus;
  const name =
    [a.students?.first_name, a.students?.last_name].filter(Boolean).join(" ") || "Student";
  const map = mapLink(a.latitude, a.longitude);
  const call = telHref(a.students?.phone);
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          {alertTypeLabel(a.alert_type)} — {a.accommodations?.name ?? "Residence"}
          {a.rooms?.room_number ? `, room ${a.rooms.room_number}` : ""}
        </span>
        <Badge
          variant={
            status === "open" ? "destructive" : isActiveAlert(status) ? "default" : "secondary"
          }
        >
          {STAFF_STATUS_LABEL[status]}
        </Badge>
      </div>
      <p className="text-muted-foreground">
        {name}
        {a.students?.student_number ? ` · ${a.students.student_number}` : ""} ·{" "}
        {saTime(a.created_at)} ({minutesAgo(a.created_at)})
      </p>
      {a.message && <p>"{a.message}"</p>}
      {a.acknowledged_by_name && (
        <p className="text-xs text-muted-foreground">
          Responding: {a.acknowledged_by_name}
          {a.acknowledged_at ? ` · ${saTime(a.acknowledged_at)}` : ""}
        </p>
      )}
      <CompanyLine a={a} />
      {a.resolution_note && (
        <p className="text-xs text-muted-foreground">Outcome: {a.resolution_note}</p>
      )}
      <SecurityAlertTimeline alertId={a.id} live={isActiveAlert(status)} />
      <div className="flex flex-wrap gap-2">
        {map && (
          <Button asChild size="sm" variant="outline">
            <a href={map} target="_blank" rel="noreferrer">
              <MapPin className="mr-1 h-4 w-4" /> Location
            </a>
          </Button>
        )}
        {call && isActiveAlert(status) && (
          <Button asChild size="sm" variant="outline">
            <a href={call}>
              <Phone className="mr-1 h-4 w-4" /> Call student
            </a>
          </Button>
        )}
        {onAct &&
          staffNextStatuses(status).map((next) => (
            <Button
              key={next}
              size="sm"
              variant={next === "acknowledged" ? "destructive" : "outline"}
              onClick={() => onAct(next)}
            >
              {ACTION_LABEL[next]}
            </Button>
          ))}
      </div>
    </div>
  );
}

function SecurityPhoneCard({ accId }: { accId: string }) {
  const qc = useQueryClient();
  const current = useQuery({
    queryKey: ["residence-security-phone", accId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("security_phone")
        .eq("id", accId)
        .maybeSingle();
      if (error) throw error;
      return (data?.security_phone ?? "") as string;
    },
  });
  const [phone, setPhone] = useState("");
  useEffect(() => {
    setPhone(current.data ?? "");
  }, [current.data]);
  const save = async () => {
    const { error } = await supabase.rpc("set_residence_security_phone", {
      _accommodation_id: accId,
      _phone: phone,
    });
    if (error) return toast.error(error.message);
    toast.success("Security number saved — students see it next to their emergency button");
    void qc.invalidateQueries({ queryKey: ["residence-security-phone", accId] });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Security desk number</CardTitle>
        <CardDescription>
          Students at this residence can call it in one tap from their emergency page.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          inputMode="tel"
          placeholder="e.g. 015 555 0101"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Button onClick={save}>
          <Save className="mr-1 h-4 w-4" /> Save
        </Button>
      </CardContent>
    </Card>
  );
}

function CompanyLine({ a }: { a: SecurityAlertRow }) {
  const cs = (a.company_status ?? "none") as CompanyStatus;
  const name = a.security_companies?.name ?? "Security company";
  const overdue = isActiveAlert(a.status) && companyAcceptOverdue(cs, a.company_notified_at);
  const call = telHref(a.security_companies?.control_room_phone);
  let text: string;
  if (cs === "none") text = COMPANY_STATUS_LABEL.none;
  else if (cs === "notified")
    text = `${name} alerted ${minutesAgo(a.company_notified_at ?? a.created_at)} — not accepted yet`;
  else if (cs === "accepted")
    text = `${name} accepted: ${a.company_responder_name ?? "officer"}, about ${a.company_eta_minutes} min${etaClock(a.company_accepted_at, a.company_eta_minutes) ? ` (arrives ~${etaClock(a.company_accepted_at, a.company_eta_minutes)})` : ""}`;
  else if (cs === "on_scene")
    text = `${a.company_responder_name ?? "Officer"} from ${name} arrived ${a.company_on_scene_at ? saTime(a.company_on_scene_at) : ""}`;
  else text = `${name} response closed`;
  return (
    <div
      className={
        overdue || cs === "none"
          ? "rounded-md border border-destructive/50 p-2 text-xs text-destructive"
          : "text-xs"
      }
    >
      <span className="font-semibold">Security company: </span>
      {text}
      {overdue && <span className="block">No acceptance after 3 minutes — phone them now.</span>}
      {overdue && call && (
        <a className="font-semibold underline" href={call}>
          Call {name} · {a.security_companies?.control_room_phone}
        </a>
      )}
    </div>
  );
}

function SecurityCompanyCard({ accId }: { accId: string }) {
  const qc = useQueryClient();
  const data = useQuery({
    queryKey: ["residence-security-company", accId],
    queryFn: async () => {
      const [{ data: acc }, { data: list, error }] = await Promise.all([
        supabase.from("accommodations").select("security_company_id").eq("id", accId).maybeSingle(),
        supabase
          .from("security_companies")
          .select("id, name, psira_number, control_room_phone")
          .eq("status", "active")
          .order("name"),
      ]);
      if (error) throw error;
      return {
        current: (acc?.security_company_id ?? NONE) as string,
        list: list ?? [],
      };
    },
  });
  const [pick, setPick] = useState<string>(NONE);
  useEffect(() => {
    if (data.data) setPick(data.data.current);
  }, [data.data]);
  const save = async () => {
    const { error } = await supabase.rpc("set_residence_security_company", {
      _accommodation_id: accId,
      _company_id: pick === NONE ? null : pick,
    });
    if (error) return toast.error(error.message);
    toast.success(
      pick === NONE
        ? "No security company — alerts go to your team and Grow-Link staff only"
        : "Saved — new emergency alerts go to this company's control room",
    );
    void qc.invalidateQueries({ queryKey: ["residence-security-company", accId] });
  };
  const chosen = data.data?.list.find((c) => c.id === pick);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Security company (U-Alert)</CardTitle>
        <CardDescription>
          The company you choose gets every emergency alert from this residence in its control room,
          with room and location but not the student's name. Missing your company? Ask Grow-Link to
          register it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger className="max-w-xs">
              <SelectValue placeholder="Choose a company" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>No security company</SelectItem>
              {(data.data?.list ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={save} disabled={!data.data || pick === data.data.current}>
            <Save className="mr-1 h-4 w-4" /> Save
          </Button>
        </div>
        {chosen && (
          <p className="text-xs text-muted-foreground">
            {[
              chosen.psira_number && `PSIRA ${chosen.psira_number}`,
              chosen.control_room_phone && `Control room ${chosen.control_room_phone}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
