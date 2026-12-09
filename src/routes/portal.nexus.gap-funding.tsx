import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMemo, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/portal/nexus/gap-funding")({
  head: () => ({
    meta: [{ title: "Gap funding — Grow-Link Nexus" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type GapReq = {
  id: string;
  status: string;
  nsfas_award: number | null;
  landlord_rate: number | null;
  monthly_shortfall: number;
  months_needed: number;
  total_requested: number;
  reason: string | null;
  reviewer_notes: string | null;
  created_at: string;
  accommodation_id: string | null;
};

function Page() {
  const qc = useQueryClient();

  const { data: accommodations } = useQuery({
    queryKey: ["gap-accommodations"],
    queryFn: async () => {
      const { data } = await supabase
        .from("accommodations_public")
        .select("id, name")
        .order("name");
      return data ?? [];
    },
  });

  const { data: requests } = useQuery({
    queryKey: ["my-gap-requests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gap_funding_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as GapReq[];
    },
  });

  const [form, setForm] = useState({
    accommodation_id: "",
    nsfas_award: "",
    landlord_rate: "",
    months_needed: "6",
    reason: "",
  });

  const shortfall = useMemo(() => {
    const l = Number(form.landlord_rate) || 0;
    const n = Number(form.nsfas_award) || 0;
    return Math.max(0, l - n);
  }, [form.landlord_rate, form.nsfas_award]);
  const total = shortfall * (Number(form.months_needed) || 0);

  const submit = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      if (shortfall <= 0) throw new Error("Landlord rate must be higher than NSFAS award");
      const { error } = await supabase.from("gap_funding_requests").insert({
        user_id: u.user.id,
        accommodation_id: form.accommodation_id || null,
        nsfas_award: Number(form.nsfas_award),
        landlord_rate: Number(form.landlord_rate),
        monthly_shortfall: shortfall,
        months_needed: Number(form.months_needed),
        total_requested: total,
        reason: form.reason || null,
        status: "submitted",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Gap funding request submitted");
      setForm({
        accommodation_id: "",
        nsfas_award: "",
        landlord_rate: "",
        months_needed: "6",
        reason: "",
      });
      qc.invalidateQueries({ queryKey: ["my-gap-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
          Accommodation gap funding
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          If NSFAS doesn't cover your full landlord rate, request top-up funding here. Approved
          requests are reviewed by the Grow-Link finance team.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">New request</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div>
            <Label className="text-xs">Accommodation</Label>
            <Select
              value={form.accommodation_id}
              onValueChange={(v) => setForm({ ...form, accommodation_id: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select your accommodation" />
              </SelectTrigger>
              <SelectContent>
                {(accommodations ?? [])
                  .filter((a) => !!a.id)
                  .map((a) => (
                    <SelectItem key={a.id!} value={a.id!}>
                      {a.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label className="text-xs">NSFAS award (R / month)</Label>
              <Input
                type="number"
                value={form.nsfas_award}
                onChange={(e) => setForm({ ...form, nsfas_award: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Landlord rate (R / month)</Label>
              <Input
                type="number"
                value={form.landlord_rate}
                onChange={(e) => setForm({ ...form, landlord_rate: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Months needed</Label>
              <Input
                type="number"
                value={form.months_needed}
                onChange={(e) => setForm({ ...form, months_needed: e.target.value })}
              />
            </div>
          </div>
          <div className="rounded bg-muted/50 p-3 text-sm">
            Monthly shortfall: <strong>R{shortfall.toLocaleString()}</strong> · Total requested:{" "}
            <strong>R{total.toLocaleString()}</strong>
          </div>
          <div>
            <Label className="text-xs">Reason</Label>
            <Textarea
              rows={3}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Briefly explain why you need this top-up."
            />
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => submit.mutate()}
              disabled={submit.isPending || !form.landlord_rate || !form.nsfas_award}
            >
              {submit.isPending ? "Submitting…" : "Submit request"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div>
        <h2 className="font-serif text-lg font-semibold mb-2">My requests</h2>
        <div className="grid gap-2">
          {(requests ?? []).map((r) => (
            <Card key={r.id}>
              <CardContent className="p-3 text-sm">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <Badge>{r.status}</Badge>
                    <span className="ml-2 text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div>
                    <strong>R{Number(r.total_requested).toLocaleString()}</strong> (
                    {r.months_needed} mo × R{Number(r.monthly_shortfall).toLocaleString()})
                  </div>
                </div>
                {r.reviewer_notes && (
                  <div className="mt-2 rounded bg-muted p-2 text-xs">
                    Reviewer: {r.reviewer_notes}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
          {(!requests || requests.length === 0) && (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                No requests yet.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
