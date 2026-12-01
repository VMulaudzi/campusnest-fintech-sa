import { useEffect, useState } from "react";
import { Eraser } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { NAV_TRAIL_CLEARED, clearNavTrail, hasNavTrail } from "@/lib/nav-history";

/**
 * "Start fresh" control — clears the persisted navigation trail for this browser
 * (path stack, saved scroll offsets and the remembered last section) so Go Back
 * no longer returns to earlier pages. Shows a confirmation dialog first.
 */
export function ClearTrailButton({
  label = "Start fresh",
  className,
  variant = "outline",
  size = "sm",
  hideWhenEmpty = false,
}: {
  label?: string;
  className?: string;
  variant?: "outline" | "ghost" | "secondary";
  size?: "sm" | "default";
  hideWhenEmpty?: boolean;
}) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => setAvailable(hasNavTrail());
    sync();
    window.addEventListener(NAV_TRAIL_CLEARED, sync);
    return () => window.removeEventListener(NAV_TRAIL_CLEARED, sync);
  }, []);

  if (hideWhenEmpty && !available) return null;

  const handleConfirm = () => {
    clearNavTrail();
    setOpen(false);
    toast.success("Navigation history cleared");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          className={cn("gap-2", className)}
          disabled={!available}
        >
          <Eraser className="h-4 w-4" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Clear navigation history?</DialogTitle>
          <DialogDescription>
            This will remove the pages and scroll positions Grow-Link remembered in this browser.
            “Go back” will no longer return you to earlier pages until you browse again.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Keep history
          </Button>
          <Button variant="destructive" size="sm" onClick={handleConfirm} className="gap-2">
            <Eraser className="h-4 w-4" />
            Clear history
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
