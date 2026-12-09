import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, PlayCircle, RotateCcw, Save } from "lucide-react";
import {
  DEFAULT_ESCALATION_SETTINGS,
  THRIVE_EVENTS,
  THRIVE_TEMPLATE_PLACEHOLDERS,
  defaultThrivePref,
  renderThriveTemplate,
  useThriveEscalationSettings,
  useThriveNotificationPrefs,
  type ThriveEscalationSettings,
  type ThriveEventType,
  type ThriveNotificationPref,
} from "@/lib/thrive-notifications";
import { runThriveEscalationNow } from "@/lib/thrive-escalation.functions";

const PREVIEW: Record<string, string> = {
  recipient_name: "Thandi",
  student_name: "Naledi Mokoena",
  qualification: "BCom Accounting",
  band: "Red",
  advisor: "Thandi Nkosi",
  pass_probability: "42%",
  required_followups: "2",
  followups_logged: "0",
  respond_by: "12 Mar 2026",
  days_remaining: "2",
  days_overdue: "3",
  playbook: "Crisis session within 48h; contact faculty; agree recovery plan",
  closure_note: "Recovery plan agreed and signed",
};

/** Per-advisor channel + template settings and the shared escalation rules. */
export function ThriveNotificationSettingsCard() {
  const qc = useQueryClient();
  const userQ = useQuery({
    queryKey: ["auth-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  const userId = userQ.data ?? null;
  const prefsQ = useThriveNotificationPrefs(userId);
  const settingsQ = useThriveEscalationSettings();
  const runNow = useServerFn(runThriveEscalationNow);

  const events = useMemo(() => THRIVE_EVENTS, []);
  const [event, setEvent] = useState<ThriveEventType>("thrive_alert_opened");
  const [draft, setDraft] = useState<ThriveNotificationPref>(
    defaultThrivePref("thrive_alert_opened"),
  );
  const [rules, setRules] = useState<ThriveEscalationSettings>(DEFAULT_ESCALATION_SETTINGS);

  const def = events.find((e) => e.value === event)!;

  useEffect(() => {
    setDraft(prefsQ.data?.[event] ?? defaultThrivePref(event));
  }, [event, prefsQ.data]);

  useEffect(() => {
    if (settingsQ.data) setRules(settingsQ.data);
  }, [settingsQ.data]);

  const savePrefs = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Not signed in");
      if (!draft.email && !draft.sms && !draft.in_portal) {
        throw new Error("Keep at least one channel switched on for this event.");
      }
      const { error } = await supabase.from("thrive_notification_prefs").upsert(
        {
          user_id: userId,
          event_type: event,
          email: draft.email,
          sms: draft.sms,
          in_portal: draft.in_portal,
          email_subject_template: draft.email_subject_template?.trim() || null,
          email_body_template: draft.email_body_template?.trim() || null,
          sms_body_template: draft.sms_body_template?.trim() || null,
        },
        { onConflict: "user_id,event_type" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Notification settings saved");
      qc.invalidateQueries({ queryKey: ["thrive-notification-prefs", userId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveRules = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("thrive_escalation_settings").upsert(
        {
          id: "global",
          enabled: rules.enabled,
          reminder_lead_days: rules.reminder_lead_days,
          escalate_after_days: rules.escalate_after_days,
          notify_student: rules.notify_student,
          escalation_emails: rules.escalation_emails,
          escalation_phones: rules.escalation_phones,
          updated_by: userId,
        },
        { onConflict: "id" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Escalation rules saved");
      qc.invalidateQueries({ queryKey: ["thrive-escalation-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sweep = useMutation({
    mutationFn: async () => await runNow({ data: {} } as never),
    onSuccess: (res: { scanned: number; notified: number; escalated: number }) => {
      toast.success(
        `Checked ${res?.scanned ?? 0} alert(s): ${res?.notified ?? 0} message(s) sent, ${res?.escalated ?? 0} escalated.`,
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (userQ.isLoading || prefsQ.isLoading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">My Thrive alert notifications</CardTitle>
          <CardDescription>
            Choose how you are told about each risk-alert event and write your own wording. Leave a
            template blank to use the standard Grow-Link Thrive message.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="thrive-notify-event">Alert event</Label>
            <Select value={event} onValueChange={(v) => setEvent(v as ThriveEventType)}>
              <SelectTrigger id="thrive-notify-event">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {events.map((e) => (
                  <SelectItem key={e.value} value={e.value}>
                    {e.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{def.description}</p>
          </div>

          <div className="space-y-3 rounded-md border p-3">
            {(
              [
                ["in_portal", "In-portal notice"],
                ["email", "Email"],
                ["sms", "SMS"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-4">
                <Label htmlFor={`thrive-notify-${key}`} className="font-normal">
                  {label}
                </Label>
                <Switch
                  id={`thrive-notify-${key}`}
                  checked={draft[key]}
                  onCheckedChange={(v) => setDraft((d) => ({ ...d, [key]: v }))}
                />
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="thrive-notify-subject">Email subject / notice title</Label>
            <Input
              id="thrive-notify-subject"
              value={draft.email_subject_template ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, email_subject_template: e.target.value }))}
              placeholder={def.defaults.subject}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="thrive-notify-body">Email / notice message</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraft((d) => ({ ...d, email_body_template: def.defaults.body }))}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Load sample
              </Button>
            </div>
            <Textarea
              id="thrive-notify-body"
              rows={8}
              value={draft.email_body_template ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, email_body_template: e.target.value }))}
              placeholder={def.defaults.body}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="thrive-notify-sms">SMS message</Label>
            <Textarea
              id="thrive-notify-sms"
              rows={3}
              value={draft.sms_body_template ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, sms_body_template: e.target.value }))}
              placeholder={def.defaults.sms}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Available placeholders</Label>
            <div className="flex flex-wrap gap-1.5">
              {THRIVE_TEMPLATE_PLACEHOLDERS.map((p) => (
                <Badge
                  key={p}
                  variant="outline"
                  className="font-mono text-[11px]"
                >{`{{${p}}}`}</Badge>
              ))}
            </div>
          </div>

          <Button onClick={() => savePrefs.mutate()} disabled={savePrefs.isPending || !userId}>
            {savePrefs.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save my settings
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Escalation rules</CardTitle>
            <CardDescription>
              Applies to every Thrive risk alert. Reminders go out before the response deadline;
              alerts escalate to support managers and the contacts below once the deadline passes
              without the required follow-ups.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-md border p-3">
              <div>
                <Label htmlFor="thrive-rules-enabled" className="font-normal">
                  Alert notifications active
                </Label>
                <p className="text-xs text-muted-foreground">
                  Switch off to pause all Thrive alert messages.
                </p>
              </div>
              <Switch
                id="thrive-rules-enabled"
                checked={rules.enabled}
                onCheckedChange={(v) => setRules((r) => ({ ...r, enabled: v }))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="thrive-lead">Remind (days before deadline)</Label>
                <Input
                  id="thrive-lead"
                  type="number"
                  min={0}
                  max={30}
                  value={rules.reminder_lead_days}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, reminder_lead_days: Number(e.target.value) }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="thrive-escalate">Escalate (days after deadline)</Label>
                <Input
                  id="thrive-escalate"
                  type="number"
                  min={0}
                  max={30}
                  value={rules.escalate_after_days}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, escalate_after_days: Number(e.target.value) }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="thrive-notify-student" className="font-normal">
                Also notify the student
              </Label>
              <Switch
                id="thrive-notify-student"
                checked={rules.notify_student}
                onCheckedChange={(v) => setRules((r) => ({ ...r, notify_student: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="thrive-esc-emails">Escalation emails (comma separated)</Label>
              <Input
                id="thrive-esc-emails"
                value={(rules.escalation_emails ?? []).join(", ")}
                placeholder="success.manager@grow-link.co.za"
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    escalation_emails: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="thrive-esc-phones">Escalation mobile numbers (comma separated)</Label>
              <Input
                id="thrive-esc-phones"
                value={(rules.escalation_phones ?? []).join(", ")}
                placeholder="+27 82 000 0000"
                onChange={(e) =>
                  setRules((r) => ({
                    ...r,
                    escalation_phones: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }))
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => saveRules.mutate()} disabled={saveRules.isPending}>
                {saveRules.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                Save rules
              </Button>
              <Button variant="outline" onClick={() => sweep.mutate()} disabled={sweep.isPending}>
                {sweep.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <PlayCircle className="h-4 w-4 mr-2" />
                )}
                Run check now
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              The check also runs automatically every day; each alert is only notified once per
              event.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Preview</CardTitle>
            <CardDescription>Sample alert used to show how your wording will read.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
                Email / in-portal notice
              </p>
              {draft.email || draft.in_portal ? (
                <div className="rounded-md border p-3 text-sm">
                  <p className="font-medium">
                    {renderThriveTemplate(
                      draft.email_subject_template?.trim() || def.defaults.subject,
                      PREVIEW,
                    )}
                  </p>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-muted-foreground">
                    {renderThriveTemplate(
                      draft.email_body_template?.trim() || def.defaults.body,
                      PREVIEW,
                    )}
                  </pre>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Email and in-portal notices are off for this event.
                </p>
              )}
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">SMS</p>
              {draft.sms ? (
                <pre className="rounded-md border bg-success-soft p-3 whitespace-pre-wrap font-sans text-sm">
                  {renderThriveTemplate(
                    draft.sms_body_template?.trim() || def.defaults.sms,
                    PREVIEW,
                  )}
                </pre>
              ) : (
                <p className="text-sm text-muted-foreground">SMS is off for this event.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
