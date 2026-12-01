import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, ChevronDown, ChevronUp, HelpCircle, XCircle } from "lucide-react";
import type { MyBuildingsResult } from "@/lib/my-buildings";

type Check = { ok: boolean; label: string; detail: string };

/**
 * Explains, in plain language, why the signed-in account can (or cannot) see residences.
 * Purely presentational — it reads the diagnostics the buildings query already returns.
 */
export function AccessTroubleshooter({
  result,
  onRefresh,
}: {
  result: MyBuildingsResult | undefined;
  onRefresh: () => void;
}) {
  const d = result?.diagnostics;
  const count = result?.buildings.length ?? 0;
  const hasAccess = count > 0;
  // Auto-expand when there is nothing to show — that's when the explanation matters.
  const [open, setOpen] = useState(!hasAccess);

  const checks: Check[] = d
    ? [
        {
          ok: !!d.userId,
          label: "You are signed in",
          detail: d.userId ? `Signed in as ${d.email ?? "this account"}.` : "No active session found — sign in again.",
        },
        {
          ok: d.hasResidenceRole,
          label: "Your role can open the residence dashboard",
          detail: d.roles.length
            ? `Roles on your account: ${d.roles.join(", ")}.${
                d.hasResidenceRole
                  ? ""
                  : " None of these grant residence access — an admin must add the accommodation provider role."
              }`
            : "No roles are assigned to your account yet. Ask an admin to grant one.",
        },
        {
          ok: result?.seesAll ? true : d.ownedCount > 0,
          label: result?.seesAll ? "Portfolio-wide access" : "Buildings are linked to your account",
          detail: result?.seesAll
            ? `Portfolio roles see every residence — ${d.totalVisible} in total.`
            : d.ownedCount > 0
              ? `${d.ownedCount} residence${d.ownedCount === 1 ? " is" : "s are"} linked to your user ID.`
              : "No residence lists you as its owner. An admin can link buildings to you.",
        },
        {
          ok: d.emailMatchedCount === 0,
          label: "Email-only matches",
          detail:
            d.emailMatchedCount === 0
              ? "No residences rely on an email match — links are stored properly."
              : `${d.emailMatchedCount} residence${d.emailMatchedCount === 1 ? "" : "s"} match only on contact email (${d.email}). Ask an admin to link them to your account so access survives an email change.`,
        },
        {
          ok: hasAccess,
          label: "Buildings loaded",
          detail: hasAccess
            ? `${count} building${count === 1 ? "" : "s"} available in your switcher.`
            : `You can see 0 of ${d.totalVisible} residences in the portfolio.`,
        },
      ]
    : [];

  // Concrete role/building relationships that are missing, shown when nothing loads.
  const missing: { title: string; fix: string }[] = [];
  if (d && !hasAccess) {
    if (!d.userId) {
      missing.push({
        title: "No signed-in session",
        fix: "Sign in again — the dashboard can't resolve permissions without an active session.",
      });
    } else {
      if (!d.hasResidenceRole && !result?.seesAll) {
        missing.push({
          title: "Missing role: accommodation provider",
          fix: `Your account (${d.roles.length ? d.roles.join(", ") : "no roles"}) needs the accommodation provider role, or a portfolio role (super admin / manager).`,
        });
      }
      if (!result?.seesAll && d.ownedCount === 0) {
        missing.push({
          title: "Missing link: no building lists you as owner",
          fix: "An admin must link at least one residence to your user ID on the Grant building access screen.",
        });
      }
      if (d.emailMatchedCount > 0) {
        missing.push({
          title: "Weak link: buildings matched by contact email only",
          fix: `${d.emailMatchedCount} residence${d.emailMatchedCount === 1 ? "" : "s"} match ${d.email ?? "your email"} but have no owner link — convert them to proper account links.`,
        });
      }
      if (d.totalVisible === 0) {
        missing.push({
          title: "No residences exist in the portfolio yet",
          fix: "Add or import residences first — there is nothing to link an account to.",
        });
      }
    }
  }

  return (
    <Card className="mb-4">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <HelpCircle className="h-4 w-4 text-muted-foreground" />
              Access troubleshooting
            </CardTitle>
            <CardDescription>
              {hasAccess
                ? `You have access to ${count} building${count === 1 ? "" : "s"}.`
                : "You currently have access to no buildings — open this panel to see why."}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={hasAccess ? "secondary" : "destructive"}>
              {hasAccess ? "Access OK" : "No access"}
            </Badge>
            <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
              {open ? <ChevronUp className="mr-1 h-4 w-4" /> : <ChevronDown className="mr-1 h-4 w-4" />}
              {open ? "Hide details" : "Why?"}
            </Button>
          </div>
        </div>
      </CardHeader>
      {open ? (
        <CardContent className="space-y-3">
          <ul className="divide-y rounded-md border">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-3 p-3">
                {c.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                )}
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{c.label}</span>
                  <span className="block text-sm text-muted-foreground">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          {missing.length ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-sm font-medium">Missing permissions checklist</p>
              <p className="mb-2 text-xs text-muted-foreground">
                Fix these role/building relationships to make residences appear:
              </p>
              <ul className="space-y-2">
                {missing.map((m) => (
                  <li key={m.title} className="flex items-start gap-2">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{m.title}</span>
                      <span className="block text-sm text-muted-foreground">{m.fix}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={onRefresh}>
              Re-check access
            </Button>
            <Button size="sm" variant="ghost" asChild>
              <Link to="/admin/building-access">Grant building access (admins)</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Still blocked? Share your account email and the building name with your Grow-Link admin —
            they can link it on the Grant building access screen in seconds.
          </p>
        </CardContent>
      ) : null}
    </Card>
  );
}
