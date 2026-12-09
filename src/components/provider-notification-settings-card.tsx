import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, RotateCcw, Save } from "lucide-react";
import {
  DEFAULT_PROVIDER_NOTIFICATION_SETTINGS,
  SAMPLE_EMAIL_BODY,
  SAMPLE_EMAIL_SUBJECT,
  SAMPLE_WHATSAPP_BODY,
  TEMPLATE_PLACEHOLDERS,
  renderProviderTemplate,
  useProviderNotificationSettings,
  type NotifyChannel,
  type ProviderTemplateVars,
} from "@/lib/provider-notification-settings";

const PREVIEW_VARS: ProviderTemplateVars = {
  provider_name: "Bright Spark Electrical",
  provider_contact: "Thabo",
  reference: "A1B2C3D4",
  title: "Kitchen plug not working",
  description: "Issue description:\nThe wall socket trips the DB board.",
  category: "electrical",
  priority: "high",
  status: "assigned",
  building: "Thohoyandou Residence",
  room_or_area: "Room 204A",
  reporter_name: "Naledi M (student)",
  due_at: "Friday, 07 August 2026 at 16:00",
  logged_at: "31/07/2026, 18:04",
  notes: "Notes for you: Access via the caretaker.",
  completion_url: "https://grow-link.app/complete/abc123",
  sender_name: "Thohoyandou Residence",
  sign_off: "Thanks,\nThohoyandou Residence",
};

export function ProviderNotificationSettingsCard({
  userId,
}: {
  userId: string | null | undefined;
}) {
  const qc = useQueryClient();
  const settingsQ = useProviderNotificationSettings(userId);
  const saved = settingsQ.data ?? DEFAULT_PROVIDER_NOTIFICATION_SETTINGS;

  const [senderName, setSenderName] = useState("");
  const [signOff, setSignOff] = useState("");
  const [subject, setSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [waBody, setWaBody] = useState("");
  const [channels, setChannels] = useState<NotifyChannel[]>(["email", "whatsapp"]);

  useEffect(() => {
    if (!settingsQ.data) return;
    setSenderName(saved.sender_name ?? "");
    setSignOff(saved.sign_off ?? "");
    setSubject(saved.email_subject_template ?? "");
    setEmailBody(saved.email_body_template ?? "");
    setWaBody(saved.whatsapp_body_template ?? "");
    setChannels(saved.channels);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsQ.data]);

  const previewVars = useMemo<ProviderTemplateVars>(
    () => ({
      ...PREVIEW_VARS,
      sender_name: senderName.trim() || PREVIEW_VARS.sender_name,
      sign_off: signOff.trim() || PREVIEW_VARS.sign_off,
    }),
    [senderName, signOff],
  );

  const toggleChannel = (c: NotifyChannel, on: boolean) =>
    setChannels((prev) => (on ? Array.from(new Set([...prev, c])) : prev.filter((x) => x !== c)));

  const save = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Not signed in");
      if (channels.length === 0) throw new Error("Choose at least one channel");
      const { error } = await supabase.from("provider_notification_settings").upsert(
        {
          owner_user_id: userId,
          sender_name: senderName.trim() || null,
          sign_off: signOff.trim() || null,
          email_subject_template: subject.trim() || null,
          email_body_template: emailBody.trim() || null,
          whatsapp_body_template: waBody.trim() || null,
          channels,
        },
        { onConflict: "owner_user_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Notification preferences saved");
      qc.invalidateQueries({ queryKey: ["provider-notification-settings", userId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (settingsQ.isLoading) {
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
          <CardTitle className="text-base">Maintenance referral notifications</CardTitle>
          <CardDescription>
            Choose how your service providers are notified and write your own wording. Leave a
            template empty to use the standard Grow-Link message.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Preferred channels</Label>
            <div className="flex gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={channels.includes("email")}
                  onCheckedChange={(v) => toggleChannel("email", !!v)}
                />
                Email
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={channels.includes("whatsapp")}
                  onCheckedChange={(v) => toggleChannel("whatsapp", !!v)}
                />
                WhatsApp
              </label>
            </div>
            {channels.length === 0 ? (
              <p className="text-xs text-destructive">Select at least one channel.</p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pns-sender">Sender name</Label>
              <Input
                id="pns-sender"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="e.g. Thohoyandou Residence"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pns-signoff">Sign-off</Label>
              <Input
                id="pns-signoff"
                value={signOff}
                onChange={(e) => setSignOff(e.target.value)}
                placeholder="Thanks, the residence team"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pns-subject">Email subject</Label>
            <Input
              id="pns-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={SAMPLE_EMAIL_SUBJECT}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="pns-email">Email message</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEmailBody(SAMPLE_EMAIL_BODY)}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Load sample
              </Button>
            </div>
            <Textarea
              id="pns-email"
              rows={10}
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              placeholder={SAMPLE_EMAIL_BODY}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="pns-wa">WhatsApp message</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setWaBody(SAMPLE_WHATSAPP_BODY)}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Load sample
              </Button>
            </div>
            <Textarea
              id="pns-wa"
              rows={7}
              value={waBody}
              onChange={(e) => setWaBody(e.target.value)}
              placeholder={SAMPLE_WHATSAPP_BODY}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Available placeholders</Label>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_PLACEHOLDERS.map((p) => (
                <Badge
                  key={p}
                  variant="outline"
                  className="font-mono text-[11px]"
                >{`{{${p}}}`}</Badge>
              ))}
            </div>
          </div>

          <Button onClick={() => save.mutate()} disabled={save.isPending || channels.length === 0}>
            {save.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save preferences
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Preview</CardTitle>
          <CardDescription>Sample job used to show how your wording will read.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">Email</p>
            {channels.includes("email") ? (
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium">
                  {renderProviderTemplate(subject.trim() || SAMPLE_EMAIL_SUBJECT, previewVars)}
                </p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-muted-foreground">
                  {renderProviderTemplate(emailBody.trim() || SAMPLE_EMAIL_BODY, previewVars)}
                </pre>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Email is switched off for referrals.</p>
            )}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">WhatsApp</p>
            {channels.includes("whatsapp") ? (
              <pre className="rounded-md border bg-success-soft p-3 whitespace-pre-wrap font-sans text-sm">
                {renderProviderTemplate(waBody.trim() || SAMPLE_WHATSAPP_BODY, previewVars)}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">
                WhatsApp is switched off for referrals.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
