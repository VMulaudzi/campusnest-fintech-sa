import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { saTime, timelineLabel } from "@/lib/security-alerts";

const WARN = new Set(["company_not_reached", "no_company"]);

/** Step-by-step record of an emergency alert, written by the database as each thing happens. */
export function SecurityAlertTimeline({ alertId, live }: { alertId: string; live?: boolean }) {
  const q = useQuery({
    queryKey: ["security-alert-timeline", alertId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("security_alert_events")
        .select("id, actor, event, detail, created_at")
        .eq("alert_id", alertId)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: live ? 8000 : false,
  });
  if (!q.data?.length) return null;
  return (
    <ol className="space-y-1.5 border-l pl-3" aria-label="What has happened">
      {q.data.map((s) => (
        <li key={s.id} className="relative text-xs">
          <span
            className={cn(
              "absolute -left-[17px] top-1 h-2 w-2 rounded-full",
              WARN.has(s.event) ? "bg-destructive" : "bg-primary",
            )}
          />
          <span className="font-semibold">{timelineLabel(s.event)}</span>
          <span className="text-muted-foreground"> · {saTime(s.created_at)}</span>
          {s.detail && (
            <span
              className={cn(
                "block",
                WARN.has(s.event) ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {s.detail}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
