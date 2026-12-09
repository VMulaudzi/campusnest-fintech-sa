import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useMyRoles } from "@/lib/rbac";

/**
 * Permanent residence deletion — super admins only.
 *
 * A plain table delete fails because many records point at a residence, so this
 * calls the server routine that detaches those records first and then removes
 * the building with everything it owns (rooms, maintenance, documents).
 */
export function DeleteResidenceButton({
  accommodationId,
  accommodationName,
}: {
  accommodationId: string;
  accommodationName: string;
}) {
  const { data: roles = [] } = useMyRoles();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();

  if (!roles.includes("super_admin")) return null;

  const remove = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_delete_accommodation", { _id: accommodationId });
    setBusy(false);
    if (error) {
      toast.error("Could not delete the residence", { description: error.message });
      return;
    }
    toast.success(`${accommodationName} deleted`);
    setOpen(false);
    setConfirm("");
    await qc.invalidateQueries();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setConfirm("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
          <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {accommodationName}?</DialogTitle>
          <DialogDescription>
            This permanently removes the building, its rooms, assets, maintenance history and
            documents. Applications, invoices and payment records are kept but no longer linked to
            it. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="confirm-delete-residence">
            Type <span className="font-semibold">DELETE</span> to confirm
          </Label>
          <Input
            id="confirm-delete-residence"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="DELETE"
            autoComplete="off"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy || confirm.trim().toUpperCase() !== "DELETE"}
            onClick={() => void remove()}
          >
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Delete residence
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
