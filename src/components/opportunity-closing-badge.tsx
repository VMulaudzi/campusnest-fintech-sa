import { CalendarClock, CircleHelp, CalendarX2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { closingDateLabel, closingState } from "@/lib/nexus-match";

/** Closing-date label for an opportunity; undated listings are flagged clearly. */
export function OpportunityClosingBadge({ closesAt }: { closesAt: string | null | undefined }) {
  const state = closingState(closesAt);
  const label = closingDateLabel(closesAt);
  if (state === "none") {
    return (
      <Badge
        variant="outline"
        className="gap-1 border-dashed font-normal text-muted-foreground"
        title="The provider hasn't confirmed a closing date. Check the listing before you apply."
      >
        <CircleHelp className="h-3 w-3" aria-hidden />
        {label}
      </Badge>
    );
  }
  if (state === "closed") {
    return (
      <Badge variant="outline" className="gap-1 border-destructive/40 font-normal text-destructive">
        <CalendarX2 className="h-3 w-3" aria-hidden />
        {label}
      </Badge>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${state === "today" ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
      <CalendarClock className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}
