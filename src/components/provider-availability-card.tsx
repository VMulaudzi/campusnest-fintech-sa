import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { BadgeCheck } from "lucide-react";

export type AvailabilityListing = {
  id: string;
  accepts_new_jobs: boolean;
  retainer_requested: boolean;
  retainer_requested_amount: number | null;
  retainer_request_notes: string | null;
  retainer_request_status: string;
  is_on_retainer: boolean;
  retainer_monthly_amount: number | null;
};

const REQUEST_LABEL: Record<string, string> = {
  none: "No retainer request",
  pending: "Retainer request with Grow-Link",
  approved: "Retainer approved",
  declined: "Retainer request declined",
};

/** Contractor-controlled working status and retainer request. Approval stays with Grow-Link. */
export function ProviderAvailabilityCard({ listing }: { listing: AvailabilityListing }) {
  const qc = useQueryClient();
  const [accepting, setAccepting] = useState(listing.accepts_new_jobs);
  const [wantsRetainer, setWantsRetainer] = useState(listing.retainer_requested);
  const [amount, setAmount] = useState(String(listing.retainer_requested_amount ?? ""));
  const [notes, setNotes] = useState(listing.retainer_request_notes ?? "");

  useEffect(() => {
    setAccepting(listing.accepts_new_jobs);
    setWantsRetainer(listing.retainer_requested);
    setAmount(String(listing.retainer_requested_amount ?? ""));
    setNotes(listing.retainer_request_notes ?? "");
  }, [
    listing.id,
    listing.accepts_new_jobs,
    listing.retainer_requested,
    listing.retainer_requested_amount,
    listing.retainer_request_notes,
  ]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = Number(amount.replace(/[^\d.]/g, ""));
      const { error } = await supabase
        .from("service_providers")
        .update({
          accepts_new_jobs: accepting,
          retainer_requested: wantsRetainer,
          retainer_requested_amount:
            wantsRetainer && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
          retainer_request_notes: notes.trim().slice(0, 1000) || null,
        })
        .eq("id", listing.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Saved");
      void qc.invalidateQueries({ queryKey: ["my-provider-listing"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BadgeCheck className="h-4 w-4 text-primary" aria-hidden /> My working status
        </CardTitle>
        <CardDescription>
          Tell residences whether you are taking work right now, and ask to be put on a monthly
          retainer. Grow-Link confirms retainers before they start.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
          <div>
            <p className="font-medium">Accepting new jobs</p>
            <p className="text-sm text-muted-foreground">
              Turn this off when you are fully booked. Existing bookings stay with you.
            </p>
          </div>
          <Switch
            checked={accepting}
            onCheckedChange={setAccepting}
            aria-label="Accepting new jobs"
          />
        </div>

        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">Monthly retainer</p>
              <p className="text-sm text-muted-foreground">
                {listing.is_on_retainer
                  ? `You are on a retainer of R${Number(listing.retainer_monthly_amount ?? 0).toLocaleString("en-ZA")} a month.`
                  : "You are paid per job at the moment."}
              </p>
            </div>
            <Badge variant={listing.retainer_request_status === "approved" ? "default" : "outline"}>
              {REQUEST_LABEL[listing.retainer_request_status] ?? listing.retainer_request_status}
            </Badge>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="retainer-wanted">I'd like to be on a monthly retainer</Label>
            <Switch
              id="retainer-wanted"
              checked={wantsRetainer}
              onCheckedChange={setWantsRetainer}
            />
          </div>
          {wantsRetainer ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="retainer-amount">Amount I'm asking for (R per month)</Label>
                <Input
                  id="retainer-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="retainer-notes">What it covers</Label>
                <Textarea
                  id="retainer-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Callouts, response times, buildings you'd cover…"
                />
              </div>
            </div>
          ) : null}
        </div>

        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save working status"}
        </Button>
      </CardContent>
    </Card>
  );
}
