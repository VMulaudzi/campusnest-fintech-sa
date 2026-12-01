import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BarChart3, CheckCircle2, MousePointerClick, TrendingUp, UserPlus } from "lucide-react";

type Trend = { day: string; clicks: number };

type Analytics = {
  code: string | null;
  clicks: number;
  signups: number;
  approvals: number;
  pending: number;
  signup_rate: number | null;
  approval_rate: number | null;
  conversion_rate: number | null;
  trend: Trend[];
};

const pct = (value: number | null) => (value === null ? "—" : `${value}%`);

export function ReferralAnalyticsCard({ code }: { code: string | null }) {
  const query = useQuery({
    queryKey: ["reseller-referral-analytics", code],
    queryFn: async (): Promise<Analytics> => {
      const { data, error } = await supabase.rpc("reseller_referral_analytics");
      if (error) throw new Error(error.message);
      return data as unknown as Analytics;
    },
  });

  const stats = query.data;
  const trend = stats?.trend ?? [];
  const peak = trend.reduce((max, point) => Math.max(max, point.clicks), 0);
  const last7 = trend.slice(-7).reduce((sum, point) => sum + point.clicks, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-serif text-xl">
          <BarChart3 className="h-4 w-4" aria-hidden="true" /> Referral performance
        </CardTitle>
        <CardDescription>
          How your link{code ? ` (${code})` : ""} is performing — from first click through to an
          approved residence on Grow-Link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {query.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : query.isError ? (
          <p className="text-sm text-destructive">
            {(query.error as Error).message || "Could not load your referral analytics."}
          </p>
        ) : !stats ? null : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric
                icon={<MousePointerClick className="h-4 w-4" aria-hidden="true" />}
                label="Link clicks"
                value={stats.clicks}
                hint={`${last7} in the last 7 days`}
              />
              <Metric
                icon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
                label="Referral sign-ups"
                value={stats.signups}
                hint={`${pct(stats.signup_rate)} of clicks`}
              />
              <Metric
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                label="Approved providers"
                value={stats.approvals}
                hint={`${stats.pending} still in review`}
              />
              <Metric
                icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
                label="Conversion rate"
                value={pct(stats.conversion_rate)}
                hint={`${pct(stats.approval_rate)} of sign-ups approved`}
              />
            </div>

            <div>
              <h3 className="text-sm font-medium">Clicks — last 30 days</h3>
              {peak === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  No clicks recorded yet. Share your link to start tracking.
                </p>
              ) : (
                <ul
                  className="mt-3 flex h-24 items-end gap-[3px]"
                  aria-label="Daily referral link clicks over the last 30 days"
                >
                  {trend.map((point) => (
                    <li
                      key={point.day}
                      className="flex-1 rounded-t bg-primary/70"
                      style={{ height: `${Math.max(4, (point.clicks / peak) * 100)}%` }}
                      title={`${point.day}: ${point.clicks} click${point.clicks === 1 ? "" : "s"}`}
                    >
                      <span className="sr-only">
                        {point.day}: {point.clicks} clicks
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Metric({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-center gap-2 text-muted-foreground">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
