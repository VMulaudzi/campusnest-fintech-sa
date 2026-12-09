import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getDigestSettings,
  saveDigestSettings,
  sendDigestNow,
  listDigestRuns,
} from "@/lib/maintenance-digest.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Mail, Save, Send } from "lucide-react";
import { toast } from "sonner";

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

/**
 * Schedule an email / in-app digest of maintenance insights and top projected
 * issues by building for the signed-in provider account.
 */
export function MaintenanceDigestCard() {
  const qc = useQueryClient();
  const load = useServerFn(getDigestSettings);
  const save = useServerFn(saveDigestSettings);
  const sendNow = useServerFn(sendDigestNow);
  const loadRuns = useServerFn(listDigestRuns);

  const settings = useQuery({
    queryKey: ["maintenance-digest-settings"],
    queryFn: () => load({ data: undefined }),
  });
  const runs = useQuery({
    queryKey: ["maintenance-digest-runs"],
    queryFn: () => loadRuns({ data: undefined }),
  });

  const [frequency, setFrequency] = useState("off");
  const [windowMonths, setWindowMonths] = useState("6");
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [recipients, setRecipients] = useState("");

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setFrequency(s.frequency);
    setWindowMonths(String(s.windowMonths));
    setEmailEnabled(s.emailEnabled);
    setInAppEnabled(s.inAppEnabled);
    setRecipients(s.extraRecipients.join(", "));
  }, [settings.data]);

  const persist = useMutation({
    mutationFn: () =>
      save({
        data: {
          frequency,
          emailEnabled,
          inAppEnabled,
          windowMonths: Number(windowMonths),
          extraRecipients: recipients
            .split(/[,\n;]/)
            .map((r) => r.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: () => {
      toast.success(frequency === "off" ? "Scheduled digest turned off" : "Digest schedule saved");
      void qc.invalidateQueries({ queryKey: ["maintenance-digest-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sendTest = useMutation({
    mutationFn: () => sendNow({ data: undefined }),
    onSuccess: (r) => {
      if (r.status === "failed") toast.error(r.error ?? "Digest could not be delivered");
      else
        toast.success(
          `Digest sent — ${r.buildings} building${r.buildings === 1 ? "" : "s"}${r.emailed.length ? `, emailed ${r.emailed.length} recipient(s)` : ""}`,
        );
      void qc.invalidateQueries({ queryKey: ["maintenance-digest-runs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Scheduled digest reports</CardTitle>
        <CardDescription>
          Email and in-app summaries of maintenance demand and the top projected issues for each of
          your buildings.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="md-freq" className="mb-1 block text-xs text-muted-foreground">
              Frequency
            </label>
            <Select value={frequency} onValueChange={setFrequency}>
              <SelectTrigger id="md-freq">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">Off</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label htmlFor="md-window" className="mb-1 block text-xs text-muted-foreground">
              History covered
            </label>
            <Select value={windowMonths} onValueChange={setWindowMonths}>
              <SelectTrigger id="md-window">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3">Last 3 months</SelectItem>
                <SelectItem value="6">Last 6 months</SelectItem>
                <SelectItem value="12">Last 12 months</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <Switch id="md-email" checked={emailEnabled} onCheckedChange={setEmailEnabled} />
            <Label htmlFor="md-email">Send by email</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="md-inapp" checked={inAppEnabled} onCheckedChange={setInAppEnabled} />
            <Label htmlFor="md-inapp">Show as in-app notification</Label>
          </div>
        </div>

        <div>
          <label htmlFor="md-recipients" className="mb-1 block text-xs text-muted-foreground">
            Additional email recipients (comma separated)
          </label>
          <Input
            id="md-recipients"
            value={recipients}
            onChange={(e) => setRecipients(e.target.value)}
            placeholder="ops@example.co.za, manager@example.co.za"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Your account email is always included when email delivery is on.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => persist.mutate()} disabled={persist.isPending}>
            {persist.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Save schedule
          </Button>
          <Button variant="outline" onClick={() => sendTest.mutate()} disabled={sendTest.isPending}>
            {sendTest.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Send now
          </Button>
          <p className="text-xs text-muted-foreground">
            Last sent {fmt(settings.data?.lastSentAt ?? null)} · Next{" "}
            {fmt(settings.data?.nextDueAt ?? null)}
          </p>
        </div>

        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
            <Mail className="h-4 w-4" aria-hidden="true" />
            Recent digests
          </h3>
          {runs.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (runs.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No digests have been sent yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <caption className="sr-only">Recent maintenance digest deliveries</caption>
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th scope="col" className="py-2 pr-3">
                      Sent
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Buildings
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Open issues
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Channel
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Recipients
                    </th>
                    <th scope="col" className="py-2">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(runs.data ?? []).map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2 pr-3">{fmt(r.created_at)}</td>
                      <td className="py-2 pr-3">{r.buildings_covered}</td>
                      <td className="py-2 pr-3">{r.open_issues}</td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {r.channel.replace("_", "-")}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {r.recipients.length ? r.recipients.join(", ") : "—"}
                      </td>
                      <td className="py-2">
                        <Badge variant={r.status === "sent" ? "secondary" : "destructive"}>
                          {r.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
