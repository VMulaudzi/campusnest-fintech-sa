import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleX, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { CLOSE_ISSUE_REASONS, closeReasonError, formatCloseReason } from "@/components/close-issue-reasons";

/**
 * Close a maintenance issue with a chosen reason. The reason is stored in the
 * job's audit history so it is clear who sorted it and how.
 */
export function CloseIssueDialog({
  requestId,
  status,
  trigger,
  onClosed,
}: {
  requestId: string;
  status: string;
  trigger: React.ReactNode;
  onClosed?: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");

  const close = useMutation({
    mutationFn: async () => {
      const problem = closeReasonError(reason, note);
      if (problem) throw new Error(problem);
      const { error } = await supabase.rpc("close_maintenance_request", {
        _request_id: requestId,
        _reason: formatCloseReason(reason, note),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Issue closed");
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      qc.invalidateQueries({ queryKey: ["portal-maintenance"] });
      setReason("");
      setNote("");
      setOpen(false);
      onClosed?.();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not close this issue"),
  });

  if (["cancelled", "completed", "paid"].includes(status)) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="top-3 flex max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] translate-y-0 flex-col gap-3 overflow-hidden rounded-lg p-4 data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 sm:top-[50%] sm:max-h-[85dvh] sm:w-full sm:max-w-md sm:translate-y-[-50%] sm:gap-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Close this issue?</DialogTitle>
          <DialogDescription>
            Pick why it is being closed. The reason is saved to the job&rsquo;s history.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          <RadioGroup
            value={reason}
            onValueChange={(v) => {
              setReason(v);
              close.reset();
            }}
            className="grid gap-1.5"
          >
            {CLOSE_ISSUE_REASONS.map((r) => (
              <label
                key={r.value}
                className={`flex cursor-pointer items-start gap-3 rounded-md border p-2.5 transition-colors hover:bg-muted/50 ${
                  reason === r.value ? "border-primary bg-primary/5" : ""
                }`}
              >
                <RadioGroupItem value={r.value} className="mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{r.label}</span>
                  <span className="block text-xs text-muted-foreground">{r.hint}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </div>

        <div className="shrink-0 space-y-1.5">
          <Label htmlFor="close-issue-note">
            {reason === "other" ? "Reason" : "Add a note (optional)"}
          </Label>
          <Textarea
            id="close-issue-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 500))}
            placeholder={
              reason === "other"
                ? "What happened?"
                : "Anything worth recording — parts used, who to thank…"
            }
          />
        </div>

        {close.error ? <p className="shrink-0 text-sm text-destructive">{close.error.message}</p> : null}

        <DialogFooter className="grid shrink-0 grid-cols-2 gap-2 border-t pt-3 sm:flex sm:justify-end sm:space-x-0">
          <Button variant="outline" className="h-11 sm:h-9" onClick={() => setOpen(false)} disabled={close.isPending}>
            Keep open
          </Button>
          <Button
            variant="destructive"
            className="h-11 sm:h-9"
            onClick={() => {
              const problem = closeReasonError(reason, note);
              if (problem) {
                toast.error(problem);
                return;
              }
              close.mutate();
            }}
            disabled={close.isPending}
          >
            {close.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CircleX className="mr-1 h-4 w-4" />}
            Close issue
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}
