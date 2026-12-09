import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Check, X } from "lucide-react";

type Props = {
  requestId: string;
  requestTitle: string;
  jobCardNumber?: string | null;
  quoteAmount?: number | null;
  quoteNotes?: string | null;
  quoteStatus?: string | null;
  quoteSubmittedAt?: string | null;
  trigger: React.ReactNode;
};

const money = (n: number | null | undefined) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Landlord / manager decision on a contractor's quotation for a job. */
export function MaintenanceQuoteDialog({
  requestId,
  requestTitle,
  jobCardNumber,
  quoteAmount,
  quoteNotes,
  quoteStatus,
  quoteSubmittedAt,
  trigger,
}: Props) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const qc = useQueryClient();

  const decide = useMutation({
    mutationFn: async (approve: boolean) => {
      const { error } = await supabase.rpc("decide_maintenance_quote", {
        _request_id: requestId,
        _approve: approve,
        _notes: notes || null,
      });
      if (error) throw error;
      return approve;
    },
    onSuccess: (approve) => {
      toast.success(
        approve ? "Quotation approved — the contractor can start." : "Quotation declined.",
      );
      setOpen(false);
      setNotes("");
      qc.invalidateQueries({
        predicate: (q) => String(q.queryKey[0] ?? "").includes("maintenance"),
      });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not update the quotation"),
  });

  const submitted = quoteStatus === "submitted";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quotation — {requestTitle}</DialogTitle>
          <DialogDescription>
            {jobCardNumber ? `Job card ${jobCardNumber}. ` : ""}
            Approve the price before the contractor starts, or decline with a reason.
          </DialogDescription>
        </DialogHeader>

        {quoteStatus && quoteStatus !== "none" ? (
          <div className="rounded-md border p-3 space-y-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{money(quoteAmount)}</span>
              <Badge variant="outline" className="capitalize">
                {submitted ? "Awaiting decision" : quoteStatus}
              </Badge>
            </div>
            {quoteNotes ? (
              <p className="text-muted-foreground whitespace-pre-wrap">{quoteNotes}</p>
            ) : null}
            {quoteSubmittedAt ? (
              <p className="text-xs text-muted-foreground">
                Received {new Date(quoteSubmittedAt).toLocaleString()}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No quotation has been sent for this job yet.
          </p>
        )}

        {submitted ? (
          <div className="space-y-3">
            <div>
              <Label htmlFor="quote-decision-notes">Note to the contractor (optional)</Label>
              <Textarea
                id="quote-decision-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Approved — please attend this week / Too high, please revise…"
              />
            </div>
            <div className="flex gap-2">
              <Button
                className="flex-1"
                onClick={() => decide.mutate(true)}
                disabled={decide.isPending}
              >
                {decide.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Check className="h-4 w-4 mr-2" />
                )}
                Approve quotation
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => decide.mutate(false)}
                disabled={decide.isPending}
              >
                <X className="h-4 w-4 mr-2" /> Decline
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
