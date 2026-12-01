import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { useCan, logAccessDenied, landingPathForRoles, type ModuleKey, ROLE_LABELS } from "@/lib/rbac";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShieldAlert, ArrowRight, Mail } from "lucide-react";

const CONSOLE_LABELS: Record<string, string> = {
  "/admin/dashboard": "the admin console",
  "/admin/funder-dashboard": "the funder console",
  "/admin/opportunity-analytics": "the employer console",
  "/admin/accommodations": "my residences console",
  "/portal": "my student portal",
};


export function RequireModule({
  module,
  children,
}: {
  module: ModuleKey;
  children: ReactNode;
}) {
  const { canView, isLoading, roles } = useCan();
  const nav = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const logged = useRef<string | null>(null);

  const denied = !isLoading && !canView(module);

  useEffect(() => {
    if (!denied) return;
    const key = `${module}:${path}`;
    if (logged.current === key) return;
    logged.current = key;
    void logAccessDenied({ action: "view", module, path, roles });
  }, [denied, module, path, roles]);

  if (isLoading) {
    return (
      <div className="p-8 text-sm text-muted-foreground">Loading permissions…</div>
    );
  }

  if (denied) {
    const target = landingPathForRoles(roles);
    const consoleName = CONSOLE_LABELS[target] ?? "my console";
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card className="p-8 text-center shadow-soft">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-serif text-xl font-semibold">Access restricted</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            This module isn't part of your access. The attempt has been logged.
          </p>
          <div className="mt-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Signed in as
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {roles.length > 0 ? (
                roles.map((r) => (
                  <Badge key={r} variant="secondary">
                    {ROLE_LABELS[r]}
                  </Badge>
                ))
              ) : (
                <Badge variant="outline">No role assigned</Badge>
              )}
            </div>
          </div>
          <Button className="mt-6 w-full" onClick={() => nav({ to: target })}>
            Open {consoleName}
            <ArrowRight className="ml-1 h-4 w-4" />
          </Button>

          <div className="mt-6 border-t pt-6 text-left">
            <h3 className="text-sm font-medium">Need help?</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Your current role is <strong>{roles.length > 0 ? ROLE_LABELS[roles[0]] : "No role assigned"}</strong>, which does not include this module. If you believe you need access, contact support for a role review.
            </p>
            <a
              href="mailto:support@grow-link.co.za?subject=Access%20request"
              className="mt-3 inline-flex items-center text-sm text-primary underline underline-offset-2"
            >
              <Mail className="mr-1.5 h-4 w-4" />
              Contact support
            </a>
          </div>
        </Card>
      </div>
    );
  }


  return <>{children}</>;
}

export function IfCan({
  module,
  action = "view",
  children,
  fallback = null,
}: {
  module: ModuleKey;
  action?: "view" | "write";
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { canView, canWrite } = useCan();
  const ok = action === "write" ? canWrite(module) : canView(module);
  return <>{ok ? children : fallback}</>;
}
