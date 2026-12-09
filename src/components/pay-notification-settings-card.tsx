import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Loader2, RotateCcw, Save } from "lucide-react";
import {
  PAY_EVENTS,
  PAY_TEMPLATE_PLACEHOLDERS,
  defaultPayPref,
  renderPayTemplate,
  usePayNotificationPrefs,
  type PayEventType,
  type PayNotificationPref,
} from "@/lib/pay-notification-prefs";

const PREVIEW = {
  recipient_name: "Naledi",
  student_name: "Naledi Mokoena",
  merchant_name: "Fulo 885 P Residence",
  amount: "R 3 500.00",
  period: "March 2026",
  reference: "GLP-4F92A1",
  status: "Awaiting your approval",
  category: "Accommodation",
};
const isPayEventType = (value: string): value is PayEventType =>
  PAY_EVENTS.some((option) => option.value === value);

export function PayNotificationSettingsCard({
  audience = "both",
  description,
}: {
  audience?: "student" | "merchant" | "both" | "finance";
  description?: string;
}) {
  const qc = useQueryClient();
  const userQ = useQuery({
    queryKey: ["auth-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  const userId = userQ.data ?? null;
  const prefsQ = usePayNotificationPrefs(userId);

  const events = useMemo(
    () =>
      PAY_EVENTS.filter(
        (e) => audience === "both" || e.audience === "both" || e.audience === audience,
      ),
    [audience],
  );

  const [event, setEvent] = useState<PayEventType>(events[0]?.value ?? "pay_schedule_month_due");
  const [draft, setDraft] = useState<PayNotificationPref>(defaultPayPref(event));

  const def = PAY_EVENTS.find((e) => e.value === event)!;

  useEffect(() => {
    const saved = prefsQ.data?.[event] ?? defaultPayPref(event);
    setDraft(saved);
  }, [event, prefsQ.data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Not signed in");
      if (!draft.email && !draft.sms && !draft.in_portal) {
        throw new Error("Keep at least one channel switched on for this event.");
      }
      const { error } = await supabase.from("pay_notification_prefs").upsert(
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
      qc.invalidateQueries({ queryKey: ["pay-notification-prefs", userId] });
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
          <CardTitle className="text-base">Grow-Link Pay notifications</CardTitle>
          <CardDescription>
            {description ??
              "Choose how you are told about each payment release event, and write your own wording. Leave a template blank to use the standard Grow-Link Pay message."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pay-notify-event">Release event</Label>
            <Select
              value={event}
              onValueChange={(value) => {
                if (isPayEventType(value)) setEvent(value);
              }}
            >
              <SelectTrigger id="pay-notify-event">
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
                <Label htmlFor={`pay-notify-${key}`} className="font-normal">
                  {label}
                </Label>
                <Switch
                  id={`pay-notify-${key}`}
                  checked={draft[key]}
                  onCheckedChange={(v) => setDraft((d) => ({ ...d, [key]: v }))}
                />
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-notify-subject">Email subject / notice title</Label>
            <Input
              id="pay-notify-subject"
              value={draft.email_subject_template ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, email_subject_template: e.target.value }))}
              placeholder={def.defaults.subject}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="pay-notify-body">Email / notice message</Label>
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
              id="pay-notify-body"
              rows={8}
              value={draft.email_body_template ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, email_body_template: e.target.value }))}
              placeholder={def.defaults.body}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-notify-sms">SMS message</Label>
            <Textarea
              id="pay-notify-sms"
              rows={3}
              value={draft.sms_body_template ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, sms_body_template: e.target.value }))}
              placeholder={def.defaults.sms}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Available placeholders</Label>
            <div className="flex flex-wrap gap-1.5">
              {PAY_TEMPLATE_PLACEHOLDERS.map((p) => (
                <Badge
                  key={p}
                  variant="outline"
                  className="font-mono text-[11px]"
                >{`{{${p}}}`}</Badge>
              ))}
            </div>
          </div>

          <Button onClick={() => save.mutate()} disabled={save.isPending || !userId}>
            {save.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save settings
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Preview</CardTitle>
          <CardDescription>Sample payment used to show how your wording will read.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
              Email / in-portal notice
            </p>
            {draft.email || draft.in_portal ? (
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium">
                  {renderPayTemplate(
                    draft.email_subject_template?.trim() || def.defaults.subject,
                    PREVIEW,
                  )}
                </p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-muted-foreground">
                  {renderPayTemplate(
                    draft.email_body_template?.trim() || def.defaults.body,
                    PREVIEW,
                  )}
                </pre>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Email and in-portal notices are switched off for this event.
              </p>
            )}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">SMS</p>
            {draft.sms ? (
              <pre className="rounded-md border bg-success-soft p-3 whitespace-pre-wrap font-sans text-sm">
                {renderPayTemplate(draft.sms_body_template?.trim() || def.defaults.sms, PREVIEW)}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">SMS is switched off for this event.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
