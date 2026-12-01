import { useState } from "react";
import { Loader2, Link2Off } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const MIN_REASON = 5;

/** Store why provider access was removed, for later admin review. */
export async function recordAccessRevocation(input: {
  accommodationId: string;
  accommodationName?: string | null;
  previousOwnerUserId?: string | null;
  previousOwnerLabel?: string | null;
  reason: string;
}) {
  const reason = input.reason.trim();
  if (reason.length < MIN_REASON) throw new Error("Please give a reason (at least 5 characters).");
  const { data: userRes } = await supabase.auth.getUser();
  const { error } = await supabase.from("provider_access_revocations").insert({
    accommodation_id: input.accommodationId,
    accommodation_name: input.accommodationName ?? null,
    previous_owner_user_id: input.previousOwnerUserId ?? null,
    previous_owner_label: input.previousOwnerLabel ?? null,
    reason,
    actor_user_id: userRes.user?.id ?? null,
    actor_email: userRes.user?.email ?? null,
  });
  if (error) throw error;
}

/**
 * Confirmation dialog that makes a written reason mandatory before provider
 * access to a residence is removed.
 */
export function UnlinkReasonDialog({
  open,
  onOpenChange,
  accommodationName,
  providerLabel,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  accommodationName: string;
  providerLabel?: string | null;
  busy?: boolean;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const tooShort = reason.trim().length < MIN_REASON;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setReason("");
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Remove provider access</DialogTitle>
          <DialogDescription>
            {providerLabel ? `${providerLabel} will lose access to ` : "The linked provider will lose access to "}
            {accommodationName}. A reason is required and is stored for later review.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="unlink-reason">Reason for removing access</Label>
          <Textarea
            id="unlink-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 1000))}
            placeholder="e.g. Contract ended, residence transferred to another provider, compliance issue"
            rows={4}
            aria-describedby="unlink-reason-help"
          />
          <p id="unlink-reason-help" className="text-xs text-muted-foreground">
            {tooShort ? "At least 5 characters." : `${reason.trim().length}/1000 characters.`}
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            className="gap-2"
            disabled={tooShort || busy}
            onClick={() => onConfirm(reason.trim())}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2Off className="h-4 w-4" />}
            Remove access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
