import { Building2, Landmark } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { OWNERSHIP_SHORT, asOwnership } from "@/lib/accommodation-ownership";

/** Private accommodation vs university-owned, shown the same way on every Student Housing screen. */
export function OwnershipBadge({ ownership, className }: { ownership: string | null | undefined; className?: string }) {
  const o = asOwnership(ownership);
  const Icon = o === "university" ? Landmark : Building2;
  return (
    <Badge
      variant="outline"
      className={`gap-1 whitespace-nowrap ${o === "university" ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground"} ${className ?? ""}`}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {OWNERSHIP_SHORT[o]}
    </Badge>
  );
}
