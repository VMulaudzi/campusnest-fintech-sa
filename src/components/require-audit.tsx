import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShieldAlert, EyeOff } from "lucide-react";
import { logAccessDenied, ROLE_LABELS } from "@/lib/rbac";
import { AUDIT_POLICY, useAuditClearance, type AuditSurface } from "@/lib/audit-visibility";

/** Gates an audit surface and logs denied attempts. */
export function RequireAudit({
  surface,
  children,
}: {
  surface: AuditSurface;
  children: ReactNode;
}) {
  const { canView, isLoading, roles } = useAuditClearance(surface);
  const nav = useNavigate();
  const logged = useRef(false);
  const denied = !isLoading && !canView;

  useEffect(() => {
    if (!denied || logged.current) return;
    logged.current = true;
    void logAccessDenied({ action: "view", module: "audit_log", roles });
  }, [denied, roles]);

  if (isLoading) {
    return <div className="p-8 text-sm text-muted-foreground">Loading permissions…</div>;
  }

  if (denied) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card className="p-8 text-center shadow-soft">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-serif text-xl font-semibold">Audit access restricted</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {AUDIT_POLICY[surface].label} is limited to authorised roles. This attempt has been
            logged.
            {roles.length > 0 && (
              <>
                {" "}
                Your current role{roles.length > 1 ? "s" : ""}:{" "}
                {roles.map((r) => ROLE_LABELS[r]).join(", ")}.
              </>
            )}
          </p>
          <div className="mt-6 flex justify-center">
            <Button variant="outline" onClick={() => nav({ to: "/admin/dashboard" })}>
              Go to dashboard
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}

/** Banner explaining that personal detail is hidden for the viewer's role. */
export function MaskedAuditNotice({ className }: { className?: string }) {
  return (
    <div
      className={`flex items-start gap-2 rounded-md border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground ${className ?? ""}`}
    >
      <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <p>
        <Badge variant="outline" className="mr-1.5">
          Restricted view
        </Badge>
        Names, email addresses, record ids and free-text notes are masked for your role. Ask a super
        admin for the unmasked audit trail.
      </p>
    </div>
  );
}
