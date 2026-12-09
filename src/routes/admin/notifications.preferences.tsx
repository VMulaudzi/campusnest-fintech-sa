import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/admin/notifications/preferences")({
  component: NotificationPreferencesPage,
});

const EVENT_GROUPS: Array<{
  category: string;
  description: string;
  events: Array<{ type: string; label: string; hint: string }>;
}> = [
  {
    category: "Accreditation milestones",
    description: "Application lifecycle updates",
    events: [
      {
        type: "submitted",
        label: "Application submitted",
        hint: "A new accreditation application is submitted",
      },
      { type: "under_review", label: "Under review", hint: "Application moves to review" },
      {
        type: "verdict",
        label: "Verdict issued",
        hint: "Accredit, conditional, or reject outcome",
      },
      {
        type: "auto_reject",
        label: "Critical auto-reject",
        hint: "Automatic rejection due to a critical failure",
      },
    ],
  },
  {
    category: "Remediation",
    description: "Follow-up and re-inspection events",
    events: [
      {
        type: "remediation_opened",
        label: "Remediation opened",
        hint: "A remediation plan has been opened",
      },
      {
        type: "resubmission_requested",
        label: "Resubmission received",
        hint: "Applicant resubmitted for re-inspection",
      },
    ],
  },
];

type Pref = { event_type: string; enabled: boolean };

function NotificationPreferencesPage() {
  const qc = useQueryClient();

  const { data: prefs = [], isLoading } = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_preferences")
        .select("event_type,enabled");
      if (error) throw error;
      return (data ?? []) as Pref[];
    },
  });

  const prefMap = new Map(prefs.map((p) => [p.event_type, p.enabled]));

  const toggle = useMutation({
    mutationFn: async ({ eventType, enabled }: { eventType: string; enabled: boolean }) => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in");
      const { error } = await supabase
        .from("notification_preferences")
        .upsert(
          { user_id: uid, event_type: eventType, enabled },
          { onConflict: "user_id,event_type" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notification-preferences"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Notification preferences"
        description="Choose which in-app notifications you want to receive. Turning an event off stops new notifications of that type from being created for you."
      />

      {EVENT_GROUPS.map((group) => (
        <Card key={group.category}>
          <CardHeader>
            <CardTitle className="text-base">{group.category}</CardTitle>
            <CardDescription>{group.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {group.events.map((ev) => {
              const enabled = prefMap.get(ev.type) ?? true;
              return (
                <div key={ev.type} className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <Label htmlFor={`pref-${ev.type}`} className="text-sm font-medium">
                      {ev.label}
                    </Label>
                    <p className="text-xs text-muted-foreground">{ev.hint}</p>
                  </div>
                  <Switch
                    id={`pref-${ev.type}`}
                    checked={enabled}
                    disabled={isLoading || toggle.isPending}
                    onCheckedChange={(v) => toggle.mutate({ eventType: ev.type, enabled: v })}
                  />
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
