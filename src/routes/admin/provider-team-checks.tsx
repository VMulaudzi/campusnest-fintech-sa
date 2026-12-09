import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Loader2, ShieldCheck, TriangleAlert, XCircle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  runProviderTeamAccessAudit,
  type AuditCheck,
  type AuditResult,
} from "@/lib/provider-team-audit.functions";

export const Route = createFileRoute("/admin/provider-team-checks")({
  head: () => ({
    meta: [
      { title: "Provider access checklist — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Run live end-to-end checks confirming residence team access is granted only after verification and never by setting a password on an existing account.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="audit_log">
      <Page />
    </RequireModule>
  ),
});

const STATUS_META = {
  pass: { label: "Passed", icon: CheckCircle2, className: "text-primary" },
  warn: { label: "Needs attention", icon: TriangleAlert, className: "text-muted-foreground" },
  fail: { label: "Failed", icon: XCircle, className: "text-destructive" },
} as const;

function CheckRow({ check }: { check: AuditCheck }) {
  const meta = STATUS_META[check.status];
  const Icon = meta.icon;
  return (
    <li className="rounded-lg border p-4">
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${meta.className}`} aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{check.title}</h3>
            <Badge variant={check.status === "fail" ? "destructive" : "secondary"}>
              {meta.label}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">{check.intent}</p>
          <p className="text-sm">{check.detail}</p>
          {check.offenders && check.offenders.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {check.offenders.map((o) => (
                <li key={`${o.label}-${o.note}`}>
                  <span className="font-medium text-foreground">{o.label}</span> — {o.note}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}

function Page() {
  const run = useServerFn(runProviderTeamAccessAudit);
  const audit = useMutation<AuditResult>({
    mutationFn: () => run({}),
    onError: (e: Error) => toast.error(e.message || "The checklist could not be completed."),
  });

  const result = audit.data;
  const failed = result?.checks.filter((c) => c.status === "fail").length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Provider access checklist"
        description="Run live checks against the real system to confirm residence team access is only granted after verification, and that a password can never be set on an email that already has an account."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            End-to-end verification
          </CardTitle>
          <CardDescription>
            Each item exercises the live backend — access rules, the sign-up service and current
            data — so the outcome is evidence rather than a written promise. Nothing is changed by
            running it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => audit.mutate()} disabled={audit.isPending}>
              {audit.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> Running
                  checks…
                </>
              ) : (
                "Run checklist"
              )}
            </Button>
            {result && (
              <p className="text-sm text-muted-foreground" role="status">
                Last run {new Date(result.ranAt).toLocaleString()} —{" "}
                {failed === 0 ? "all checks passed." : `${failed} check(s) failed.`}
              </p>
            )}
          </div>

          {result && (
            <ul className="space-y-3">
              {result.checks.map((c) => (
                <CheckRow key={c.id} check={c} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
