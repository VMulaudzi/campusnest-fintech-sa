import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getAlertSettings,
  saveAlertSettings,
  previewAlertSpikes,
  runAlertCheckNow,
  listAlertEvents,
} from "@/lib/maintenance-alerts.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { BellRing, Loader2, Save, Send } from "lucide-react";
import { toast } from "sonner";

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-ZA", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

/**
 * Configure and monitor maintenance spike alerts: notify this account when a
 * building's open issues, urgent issues, or demand score over the last 30 days
 * crosses the thresholds set here.
 */
export function MaintenanceAlertCard() {
  const qc = useQueryClient();
  const load = useServerFn(getAlertSettings);
  const save = useServerFn(saveAlertSettings);
  const preview = useServerFn(previewAlertSpikes);
  const runNow = useServerFn(runAlertCheckNow);
  const loadEvents = useServerFn(listAlertEvents);

  const settings = useQuery({
    queryKey: ["maintenance-alert-settings"],
    queryFn: () => load({ data: undefined }),
  });
  const events = useQuery({
    queryKey: ["maintenance-alert-events"],
    queryFn: () => loadEvents({ data: undefined }),
  });

  const [enabled, setEnabled] = useState(false);
  const [openThreshold, setOpenThreshold] = useState("5");
  const [urgentThreshold, setUrgentThreshold] = useState("2");
  const [scoreThreshold, setScoreThreshold] = useState("60");
  const [cooldownHours, setCooldownHours] = useState("24");
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [recipients, setRecipients] = useState("");

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setEnabled(s.enabled);
    setOpenThreshold(String(s.openThreshold));
    setUrgentThreshold(String(s.urgentThreshold));
    setScoreThreshold(String(s.scoreThreshold));
    setCooldownHours(String(s.cooldownHours));
    setEmailEnabled(s.emailEnabled);
    setInAppEnabled(s.inAppEnabled);
    setRecipients(s.extraRecipients.join(", "));
  }, [settings.data]);

  const thresholds = {
    openThreshold: Number(openThreshold) || 5,
    urgentThreshold: Number(urgentThreshold) || 2,
    scoreThreshold: Number(scoreThreshold) || 60,
  };

  const persist = useMutation({
    mutationFn: () =>
      save({
        data: {
          enabled,
          ...thresholds,
          emailEnabled,
          inAppEnabled,
          cooldownHours: Number(cooldownHours) || 24,
          extraRecipients: recipients
            .split(/[,\s;]+/)
            .map((r) => r.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: () => {
      toast.success(enabled ? "Alerts on — thresholds saved" : "Alert thresholds saved");
      void qc.invalidateQueries({ queryKey: ["maintenance-alert-settings"] });
    },
    onError: (e: Error) => toast.error(e.message || "Could not save alert settings"),
  });

  const check = useMutation({
    mutationFn: () => preview({ data: thresholds }),
    onError: (e: Error) => toast.error(e.message || "Could not check thresholds"),
  });

  const sendNow = useMutation({
    mutationFn: () => runNow({ data: undefined }),
    onSuccess: (res) => {
      if (res.status === "failed") toast.error(res.error || "Alert could not be delivered");
      else if (res.alerted.length === 0)
        toast.success(`Checked ${res.checked} building(s) — nothing above threshold`);
      else toast.success(`Alert sent for ${res.alerted.join(", ")}`);
      void qc.invalidateQueries({ queryKey: ["maintenance-alert-events"] });
      void qc.invalidateQueries({ queryKey: ["maintenance-alert-settings"] });
    },
    onError: (e: Error) => toast.error(e.message || "Could not run the alert check"),
  });

  const previewRows = check.data?.buildings ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BellRing className="h-4 w-4" aria-hidden="true" />
          Spike alerts
        </CardTitle>
        <CardDescription>
          Get notified when a building's open issues, urgent issues or demand score over the last 30
          days crosses your thresholds. Last checked {fmt(settings.data?.lastCheckedAt ?? null)}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between rounded-md border p-3">
          <Label htmlFor="alert-enabled" className="text-sm font-medium">
            Alerts on
          </Label>
          <Switch id="alert-enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="alert-open" className="mb-1 block text-xs text-muted-foreground">
              Open issues at or above
            </Label>
            <Input
              id="alert-open"
              type="number"
              min={1}
              max={500}
              value={openThreshold}
              onChange={(e) => setOpenThreshold(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="alert-urgent" className="mb-1 block text-xs text-muted-foreground">
              Urgent issues at or above
            </Label>
            <Input
              id="alert-urgent"
              type="number"
              min={1}
              max={500}
              value={urgentThreshold}
              onChange={(e) => setUrgentThreshold(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="alert-score" className="mb-1 block text-xs text-muted-foreground">
              Demand score at or above
            </Label>
            <Input
              id="alert-score"
              type="number"
              min={1}
              max={100}
              value={scoreThreshold}
              onChange={(e) => setScoreThreshold(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="alert-cooldown" className="mb-1 block text-xs text-muted-foreground">
              Quiet period (hours)
            </Label>
            <Input
              id="alert-cooldown"
              type="number"
              min={1}
              max={720}
              value={cooldownHours}
              onChange={(e) => setCooldownHours(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-md border p-3">
            <Label htmlFor="alert-email" className="text-sm">
              Email me
            </Label>
            <Switch id="alert-email" checked={emailEnabled} onCheckedChange={setEmailEnabled} />
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <Label htmlFor="alert-inapp" className="text-sm">
              In-app notice
            </Label>
            <Switch id="alert-inapp" checked={inAppEnabled} onCheckedChange={setInAppEnabled} />
          </div>
        </div>

        <div>
          <Label htmlFor="alert-recipients" className="mb-1 block text-xs text-muted-foreground">
            Extra email recipients (comma separated)
          </Label>
          <Input
            id="alert-recipients"
            value={recipients}
            placeholder="manager@example.com, ops@example.com"
            onChange={(e) => setRecipients(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => persist.mutate()} disabled={persist.isPending}>
            {persist.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Save thresholds
          </Button>
          <Button variant="outline" onClick={() => check.mutate()} disabled={check.isPending}>
            {check.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            Check against thresholds
          </Button>
          <Button variant="outline" onClick={() => sendNow.mutate()} disabled={sendNow.isPending}>
            {sendNow.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Run check &amp; notify now
          </Button>
        </div>

        {check.data && (
          <div aria-live="polite">
            <p className="mb-2 text-sm font-medium">
              {check.data.spikes.length === 0
                ? "No building is above your thresholds right now."
                : `${check.data.spikes.length} building(s) above threshold.`}
            </p>
            {previewRows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <caption className="sr-only">
                    Buildings scored against the alert thresholds
                  </caption>
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th scope="col" className="py-2 pr-3">
                        Building
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        Open
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        Urgent
                      </th>
                      <th scope="col" className="py-2 pr-3">
                        Demand
                      </th>
                      <th scope="col" className="py-2">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((b) => (
                      <tr key={b.accommodationId} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">{b.buildingName}</td>
                        <td className="py-2 pr-3">{b.open}</td>
                        <td className="py-2 pr-3">{b.urgent}</td>
                        <td className="py-2 pr-3">{b.riskScore}</td>
                        <td className="py-2">
                          {b.breached.length ? (
                            <Badge variant="destructive">{b.breached.join("; ")}</Badge>
                          ) : (
                            <Badge variant="outline">Within limits</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div>
          <p className="mb-2 text-sm font-medium">Recent alerts</p>
          {(events.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No alerts have been raised yet.</p>
          ) : (
            <ul className="space-y-2">
              {(events.data ?? []).map((e) => (
                <li key={e.id} className="rounded-md border p-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{e.building_name}</span>
                    <Badge variant={e.status === "sent" ? "secondary" : "destructive"}>
                      {e.status}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {fmt(e.created_at)} · {e.channel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {e.open_count} open · {e.urgent_count} urgent · demand {e.risk_score}
                    {e.breached.length ? ` — ${e.breached.join("; ")}` : ""}
                    {e.error ? ` — ${e.error}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
