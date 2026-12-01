import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Bell, Download, Loader2, RefreshCw, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { downloadCSV } from "@/lib/table-export";
import {
  checkInternetAlerts,
  listInternetAlerts,
  listInternetTargets,
  removeInternetTarget,
  resolveInternetAlert,
  saveInternetTarget,
} from "@/lib/internet-speed.functions";

const ALL = "__all__";

export function InternetTargetsPanel({
  buildings,
}: {
  buildings: Array<{ id: string; name: string }>;
}) {
  const loadTargets = useServerFn(listInternetTargets);
  const loadAlerts = useServerFn(listInternetAlerts);
  const saveTarget = useServerFn(saveInternetTarget);
  const removeTarget = useServerFn(removeInternetTarget);
  const runCheck = useServerFn(checkInternetAlerts);
  const resolveAlert = useServerFn(resolveInternetAlert);

  const [scope, setScope] = useState<string>(ALL);
  const [mbps, setMbps] = useState("10");
  const [interval, setInterval] = useState("10");
  const [minTests, setMinTests] = useState("1");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<"open" | "resolved" | "all">("open");

  const targets = useQuery({
    queryKey: ["internet-targets"],
    queryFn: () => loadTargets({ data: undefined as never }),
  });
  const alerts = useQuery({
    queryKey: ["internet-alerts", status],
    queryFn: () => loadAlerts({ data: { status, days: 90 } }),
  });

  const submit = async () => {
    setSaving(true);
    try {
      await saveTarget({
        data: {
          accommodationId: scope === ALL ? null : scope,
          targetDownloadMbps: Number(mbps),
          intervalMinutes: Number(interval),
          minTests: Number(minTests),
          isActive: active,
        },
      });
      toast.success("Target saved.");
      await targets.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The target could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const check = async () => {
    setChecking(true);
    try {
      const res = await runCheck({ data: { lookbackHours: 168 } });
      toast.success(
        res.opened > 0
          ? `${res.opened} new alert${res.opened === 1 ? "" : "s"} raised from ${res.checked} time slots.`
          : `No new alerts. ${res.checked} time slots checked.`,
      );
      await alerts.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The check could not run.");
    } finally {
      setChecking(false);
    }
  };

  const exportAlerts = () => {
    downloadCSV("internet-alerts", alerts.data ?? [], [
      { header: "Building", value: (a) => a.building },
      { header: "From", value: (a) => new Date(a.windowStart).toLocaleString("en-ZA") },
      { header: "To", value: (a) => new Date(a.windowEnd).toLocaleString("en-ZA") },
      { header: "Interval (minutes)", value: (a) => a.intervalMinutes },
      { header: "Target (Mbps)", value: (a) => a.targetDownloadMbps },
      { header: "Measured (Mbps)", value: (a) => a.measuredDownloadMbps },
      { header: "Tests counted", value: (a) => a.testsCounted },
      { header: "Status", value: (a) => a.status },
      { header: "Resolved at", value: (a) => a.resolvedAt },
      { header: "Note", value: (a) => a.resolutionNote },
    ]);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Set the speed target</CardTitle>
          <CardDescription>
            A residence is flagged when the typical measured speed in a time slot falls below this target. The
            default applies to every residence without its own setting.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="target-scope">Applies to</Label>
              <Select value={scope} onValueChange={setScope}>
                <SelectTrigger id="target-scope"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All residences (default)</SelectItem>
                  {buildings.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="target-mbps">Target speed (Mbps)</Label>
              <Input id="target-mbps" type="number" min="1" step="0.5" value={mbps} onChange={(e) => setMbps(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="target-interval">Time interval (minutes)</Label>
              <Input id="target-interval" type="number" min="1" max="1440" value={interval} onChange={(e) => setInterval(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="target-min-tests">Tests needed in a slot</Label>
              <Input id="target-min-tests" type="number" min="1" value={minTests} onChange={(e) => setMinTests(e.target.value)} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Switch id="target-active" checked={active} onCheckedChange={setActive} />
            <Label htmlFor="target-active">Alerts switched on</Label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={submit} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save target
            </Button>
            <Button variant="outline" onClick={check} disabled={checking}>
              {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
              Check for breaches now
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Current targets</CardTitle>
          <CardDescription>One setting per residence, plus the default used everywhere else.</CardDescription>
        </CardHeader>
        <CardContent>
          {targets.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <caption className="sr-only">Internet speed targets</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-4">Applies to</th>
                    <th scope="col" className="py-2 pr-4">Target</th>
                    <th scope="col" className="py-2 pr-4">Interval</th>
                    <th scope="col" className="py-2 pr-4">Tests needed</th>
                    <th scope="col" className="py-2 pr-4">Alerts</th>
                    <th scope="col" className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {(targets.data ?? []).map((t) => (
                    <tr key={t.id ?? "default"} className="border-b last:border-0">
                      <td className="py-2 pr-4">{t.isDefault ? "All residences (default)" : (t.building ?? "Residence")}</td>
                      <td className="py-2 pr-4">{t.targetDownloadMbps} Mbps</td>
                      <td className="py-2 pr-4">every {t.intervalMinutes} min</td>
                      <td className="py-2 pr-4">{t.minTests}</td>
                      <td className="py-2 pr-4">
                        <Badge variant={t.isActive ? "default" : "outline"}>{t.isActive ? "On" : "Off"}</Badge>
                      </td>
                      <td className="py-2 text-right">
                        {!t.isDefault && t.id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                await removeTarget({ data: { id: t.id! } });
                                toast.success("Target removed; the default now applies.");
                                await targets.refetch();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "It could not be removed.");
                              }
                            }}
                          >
                            Remove
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" /> Speed alerts
              </CardTitle>
              <CardDescription>Time slots where the residence was slower than its target.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                <SelectTrigger className="w-[150px]" aria-label="Alert status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" onClick={() => void alerts.refetch()} disabled={alerts.isFetching}>
                {alerts.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Refresh
              </Button>
              <Button variant="outline" onClick={exportAlerts} disabled={!alerts.data?.length}>
                <Download className="mr-2 h-4 w-4" /> Download CSV
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {alerts.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading alerts…</div>
          ) : (alerts.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No alerts for this filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <caption className="sr-only">Internet speed alerts</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-4">Building</th>
                    <th scope="col" className="py-2 pr-4">Time slot</th>
                    <th scope="col" className="py-2 pr-4">Target</th>
                    <th scope="col" className="py-2 pr-4">Measured</th>
                    <th scope="col" className="py-2 pr-4">Tests</th>
                    <th scope="col" className="py-2 pr-4">Status</th>
                    <th scope="col" className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {(alerts.data ?? []).map((a) => (
                    <tr key={a.id} className="border-b last:border-0">
                      <td className="py-2 pr-4">{a.building ?? "Residence"}</td>
                      <td className="py-2 pr-4">
                        {new Date(a.windowStart).toLocaleString("en-ZA")} · {a.intervalMinutes} min
                      </td>
                      <td className="py-2 pr-4">{a.targetDownloadMbps} Mbps</td>
                      <td className="py-2 pr-4 font-medium text-destructive">{a.measuredDownloadMbps.toFixed(1)} Mbps</td>
                      <td className="py-2 pr-4">{a.testsCounted}</td>
                      <td className="py-2 pr-4">
                        <Badge variant={a.status === "open" ? "destructive" : "secondary"}>
                          {a.status === "open" ? "Open" : "Resolved"}
                        </Badge>
                      </td>
                      <td className="py-2 text-right">
                        {a.status === "open" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              try {
                                await resolveAlert({ data: { id: a.id, note: null } });
                                toast.success("Alert marked as resolved.");
                                await alerts.refetch();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "It could not be updated.");
                              }
                            }}
                          >
                            Mark resolved
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
