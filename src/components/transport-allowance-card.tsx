import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { applyForTransportFn, getMyTransportApplications } from "@/lib/pay-funding.functions";

const zar = (v: number | null) =>
  v == null ? "—" : `R ${Number(v).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;

export function TransportAllowanceCard() {
  const qc = useQueryClient();
  const list = useServerFn(getMyTransportApplications);
  const apply = useServerFn(applyForTransportFn);

  const q = useQuery({ queryKey: ["my-transport"], queryFn: () => list({ data: undefined as never }) });
  const [form, setForm] = useState({
    homeAddress: "",
    distanceKm: "",
    reason: "",
    requestedAmount: "",
  });

  const m = useMutation({
    mutationFn: (vars: any) => apply(vars),
    onSuccess: () => {
      toast.success("Your transport allowance application was sent.");
      setForm({ homeAddress: "", distanceKm: "", reason: "", requestedAmount: "" });
      qc.invalidateQueries({ queryKey: ["my-transport"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading || q.data?.resident) return null;

  const apps = q.data?.applications ?? [];
  const open = apps.find((a) => ["submitted", "under_review", "approved"].includes(a.status));

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Bus className="h-4 w-4" /> Transport allowance</CardTitle>
        <CardDescription>
          You are not staying in a funded residence, so you can apply for a monthly transport allowance instead.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {apps.length > 0 && (
          <div className="space-y-2">
            {apps.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                <div>
                  <div className="font-medium">{a.academicYear} transport allowance</div>
                  <div className="text-xs text-muted-foreground">
                    Asked for {zar(a.requestedAmount)}{a.approvedAmount ? ` · approved ${zar(a.approvedAmount)} a month` : ""}
                    {a.decisionReason ? ` · ${a.decisionReason}` : ""}
                  </div>
                </div>
                <Badge variant="outline" className="capitalize">{a.status.replace(/_/g, " ")}</Badge>
              </div>
            ))}
          </div>
        )}

        {!open && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="text-xs">Home address</Label>
              <Input value={form.homeAddress} onChange={(e) => setForm({ ...form, homeAddress: e.target.value })} placeholder="Where you travel from" />
            </div>
            <div>
              <Label className="text-xs">Distance to campus (km)</Label>
              <Input type="number" step="0.1" value={form.distanceKm} onChange={(e) => setForm({ ...form, distanceKm: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Amount you need each month</Label>
              <Input type="number" step="0.01" value={form.requestedAmount} onChange={(e) => setForm({ ...form, requestedAmount: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Why you need transport</Label>
              <Textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </div>
            <div>
              <Button
                disabled={m.isPending || !form.homeAddress.trim()}
                onClick={() =>
                  m.mutate({
                    data: {
                      academicYear: new Date().getFullYear(),
                      homeAddress: form.homeAddress.trim(),
                      distanceKm: form.distanceKm ? Number(form.distanceKm) : null,
                      reason: form.reason.trim(),
                      requestedAmount: form.requestedAmount ? Number(form.requestedAmount) : null,
                    },
                  })
                }
              >
                Apply for transport
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
