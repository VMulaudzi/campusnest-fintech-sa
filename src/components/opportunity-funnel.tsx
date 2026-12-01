import { HelpCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export type FunnelCounts = {
  impressions: number;
  views: number;
  clicks: number;
  applications: number;
};

export const METRIC_HELP = {
  impressions:
    "Impressions — how many times this listing appeared in a student's match or search results list. Counted once per listing per browser session.",
  views:
    "Views — how many times students opened the full opportunity detail page. Counted once per listing per browser session.",
  clicks:
    "Apply clicks — how many times someone clicked through to the provider's application link from the detail page.",
  applications:
    "Applications — applications recorded inside Grow-Link Nexus for this listing during the selected period.",
  ctr: "Click-through rate — apply clicks ÷ detail-page views.",
  applicationRate: "Application rate — applications ÷ detail-page views.",
  dropOff:
    "Drop-off — the share of people who reached one funnel stage but did not continue to the next one.",
  conversion:
    "Overall conversion — applications ÷ impressions: the share of everyone who saw the listing who ended up applying.",
} as const;

export function MetricInfo({ text, label }: { text: string; label?: string }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label ? `What is ${label}?` : "Metric explanation"}
            className="inline-flex text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function rate(n: number, d: number) {
  if (!d) return 0;
  return Math.round((n / d) * 1000) / 10;
}

/**
 * Horizontal funnel: impression → view → click → application, with a
 * drop-off strip between each pair of stages.
 */
export function OpportunityFunnel({
  counts,
  compact = false,
}: {
  counts: FunnelCounts;
  compact?: boolean;
}) {
  const stages = [
    { key: "impressions", label: "Impressions", value: counts.impressions, help: METRIC_HELP.impressions },
    { key: "views", label: "Views", value: counts.views, help: METRIC_HELP.views },
    { key: "clicks", label: "Apply clicks", value: counts.clicks, help: METRIC_HELP.clicks },
    { key: "applications", label: "Applications", value: counts.applications, help: METRIC_HELP.applications },
  ];
  const top = Math.max(counts.impressions, counts.views, counts.clicks, counts.applications, 1);

  return (
    <div className={compact ? "space-y-1.5" : "space-y-3"}>
      {stages.map((s, i) => {
        const prev = i === 0 ? null : stages[i - 1];
        const step = prev ? rate(s.value, prev.value) : 100;
        const dropped = prev ? Math.max(prev.value - s.value, 0) : 0;
        const dropPct = prev ? Math.max(100 - step, 0) : 0;
        return (
          <div key={s.key}>
            {prev && (
              <div className="flex items-center gap-2 pb-1 pl-1 text-[11px] text-muted-foreground">
                <span className="inline-block h-3 w-px bg-border" />
                <span>
                  {dropped.toLocaleString()} dropped off ({Math.round(dropPct * 10) / 10}%) ·{" "}
                  {Math.round(step * 10) / 10}% continued
                </span>
                <MetricInfo text={METRIC_HELP.dropOff} label="drop-off" />
              </div>
            )}
            <div className="flex items-center gap-3">
              <div className="flex w-28 shrink-0 items-center gap-1 text-xs text-muted-foreground">
                {s.label}
                <MetricInfo text={s.help} label={s.label.toLowerCase()} />
              </div>
              <div className="h-6 min-w-0 flex-1 overflow-hidden rounded-md bg-muted">
                <div
                  className="flex h-full items-center justify-end rounded-md bg-primary/80 px-2 transition-all"
                  style={{ width: `${Math.max((s.value / top) * 100, s.value > 0 ? 6 : 0)}%` }}
                >
                  {s.value > 0 && (
                    <span className="text-[11px] font-medium tabular-nums text-primary-foreground">
                      {s.value.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
              <div className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {s.value === 0 && "0"}
                {s.value > 0 && `${Math.round(rate(s.value, stages[0].value) * 10) / 10}%`}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
