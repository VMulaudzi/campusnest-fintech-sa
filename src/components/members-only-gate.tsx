import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Building2, Compass, GraduationCap, Home, Loader2, Lock, Wallet } from "lucide-react";
import type { SignUpChoice } from "@/components/signup-panel";

/** Registration paths offered straight from the gate, one per audience. */
const ROLE_ROUTES: { role: SignUpChoice; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { role: "student", label: "Student needing accommodation", hint: "Apply for a managed room", icon: GraduationCap },
  { role: "graduate", label: "Student or graduate exploring opportunities", hint: "Bursaries, internships and jobs", icon: Compass },
  { role: "university", label: "University / institution staff", hint: "Coordinate housing for your students", icon: Building2 },
  { role: "funder", label: "Bursary funder", hint: "Track funding and disbursements", icon: Wallet },
  { role: "provider", label: "Accommodation provider", hint: "List and manage your residences", icon: Home },
];

/**
 * Renders children only for signed-in accounts (students, universities,
 * funders, providers and staff). Signed-out visitors get a sign-in prompt.
 */
export function MembersOnlyGate({
  children,
  title = "Sign in to browse residences",
  description = "Accredited residence listings are available to registered Grow-Link accounts — students, universities, bursary funders, accommodation providers and staff.",
}: {
  children: React.ReactNode;
  title?: string;
  description?: string;
}) {
  const [state, setState] = useState<"loading" | "in" | "out">("loading");

  useEffect(() => {
    let active = true;
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (active) setState(session ? "in" : "out");
    });
    supabase.auth.getSession().then(({ data }) => {
      if (active) setState(data.session ? "in" : "out");
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  if (state === "loading") {
    return (
      <div className="flex justify-center py-24" role="status" aria-label="Checking your session">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === "out") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <Card>
          <CardContent className="space-y-4 p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-primary">{title}</h1>
            <p className="text-sm text-muted-foreground">{description}</p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button asChild>
                <Link to="/auth" search={{ mode: "signin" as const }}>Sign in</Link>
              </Button>
            </div>
            <div className="space-y-2 pt-4 text-left">
              <p className="text-center text-sm font-medium">
                New to Grow-Link? Create the account that matches your role:
              </p>
              <ul className="grid gap-2" aria-label="Choose your registration type">
                {ROLE_ROUTES.map(({ role, label, hint, icon: Icon }) => (
                  <li key={role}>
                    <Link
                      to="/auth"
                      search={{ mode: "signup" as const, as: role }}
                      className="flex items-start gap-3 rounded-lg border border-border bg-background p-3 transition hover:border-primary hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="mt-0.5 rounded-md bg-primary/10 p-1.5 text-primary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1">
                        <span className="block text-sm font-medium">{label}</span>
                        <span className="block text-xs text-muted-foreground">{hint}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
