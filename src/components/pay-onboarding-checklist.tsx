import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";
import { getPayOnboardingChecklist } from "@/lib/pay-onboarding.functions";

export function PayOnboardingChecklist() {
  const fn = useServerFn(getPayOnboardingChecklist);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["pay-onboarding-checklist"],
    queryFn: () => fn({ data: undefined as never }),
  });

  if (isLoading) return <Skeleton className="h-56 w-full" />;
  if (isError || !data) return null;

  const pct = Math.round((data.completed / data.total) * 100);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Getting Grow-Link Pay running</CardTitle>
            <CardDescription>
              {data.next
                ? `Next up: ${data.next.title}.`
                : "Every set-up step is complete — you are running a full payment cycle."}
            </CardDescription>
          </div>
          <Badge variant={data.completed === data.total ? "secondary" : "outline"}>
            {data.completed} of {data.total} done
          </Badge>
        </div>
        <Progress value={pct} className="mt-3 h-2" />
      </CardHeader>
      <CardContent className="space-y-2">
        {data.steps.map((step, i) => {
          const isNext = data.next?.key === step.key;
          return (
            <div
              key={step.key}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3 ${
                isNext ? "border-primary/60 bg-primary/5" : "border-border"
              }`}
            >
              <div className="flex min-w-0 gap-3">
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {i + 1}. {step.title}
                    {isNext && <span className="ml-2 text-xs text-primary">Do this next</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{step.description}</p>
                </div>
              </div>
              <Button asChild size="sm" variant={isNext ? "default" : "outline"}>
                <Link to={step.to}>
                  {step.done ? "Review" : "Open"}
                  <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
