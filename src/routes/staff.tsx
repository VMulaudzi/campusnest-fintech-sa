import { createFileRoute, Outlet, Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, LogOut, ShieldAlert, ClipboardCheck, Banknote } from "lucide-react";
import { BRAND_LOGO_URL } from "@/lib/brand";
import { fetchMyRoles, landingPathForRoles, logAccessDenied, type AppRole } from "@/lib/rbac";

/** Roles that may review and approve their institution's funded students. */
export const STAFF_ROLES: AppRole[] = [
  "university_staff",
  "university_approver",
  "super_admin",
];

export const Route = createFileRoute("/staff")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Staff portal — Grow-Link" },
      { name: "description", content: "Institution staff sign-in to review and approve funded students each month." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffLayout,
});

function StaffLayout() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const { data } = await supabase.auth.getUser();
      const next = data.user ? await fetchMyRoles() : [];
      if (!mounted) return;
      setEmail(data.user?.email ?? null);
      setRoles(next);
      setChecking(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setEmail(s?.user?.email ?? null);
      if (s?.user) void fetchMyRoles().then(setRoles);
      else setRoles([]);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    router.invalidate();
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!email) return <StaffSignIn returnTo={pathname} />;

  const allowed = roles.some((r) => STAFF_ROLES.includes(r));
  if (!allowed) {
    void logAccessDenied({ action: "view", module: "dashboard", path: "/staff", roles });
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-serif text-xl font-semibold">Staff access only</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            This portal is for institution staff who approve funded students. Ask your Grow-Link administrator to add
            you as staff for your institution. This attempt has been logged.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Button asChild>
              <Link to={landingPathForRoles(roles)}>Go to my dashboard</Link>
            </Button>
            <Button variant="outline" onClick={signOut}>Sign out</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="gl-app-shell min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-2 sm:py-3">
          <img src={BRAND_LOGO_URL} alt="Grow-Link" className="h-9 w-9 shrink-0 object-contain sm:h-11 sm:w-11" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-serif text-base font-semibold leading-tight sm:text-lg">Staff Portal</div>
            <span className="hidden truncate text-xs text-muted-foreground sm:block">{email}</span>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/staff">
              <ClipboardCheck className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Approvals</span>
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/staff/payments">
              <Banknote className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Payments</span>
            </Link>
          </Button>

          <Button variant="ghost" size="sm" onClick={signOut} aria-label="Sign out">
            <LogOut className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <Outlet />
      </main>
    </div>
  );
}

function StaffSignIn({ returnTo }: { returnTo?: string }) {
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [busy, setBusy] = useState(false);
  const target = returnTo && returnTo.startsWith("/staff") ? returnTo : "/staff";

  const handlePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await signInWithPasswordUnblocked(String(fd.get("email")), String(fd.get("password")));
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Signed in");
  };

  const handleMagic = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: String(fd.get("email")),
      options: { emailRedirectTo: `${window.location.origin}${target}` },
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Check your email for a sign-in link.");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mb-2 flex justify-center">
            <ClipboardCheck className="h-8 w-8 text-primary" />
          </div>
          <CardTitle>Staff portal</CardTitle>
          <CardDescription>
            Sign in with your institution email to review and approve this month&apos;s funded students.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-1 rounded-md bg-muted p-1 text-sm">
            <button
              type="button"
              onClick={() => setMode("password")}
              className={`flex-1 rounded px-2 py-1 ${mode === "password" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => setMode("magic")}
              className={`flex-1 rounded px-2 py-1 ${mode === "magic" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              Email link
            </button>
          </div>
          {mode === "password" ? (
            <form onSubmit={handlePassword} className="space-y-3">
              <div>
                <Label htmlFor="se">Email</Label>
                <Input id="se" name="email" type="email" required autoComplete="email" />
              </div>
              <div>
                <Label htmlFor="sp">Password</Label>
                <Input id="sp" name="password" type="password" required autoComplete="current-password" />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Sign in
              </Button>
            </form>
          ) : (
            <form onSubmit={handleMagic} className="space-y-3">
              <div>
                <Label htmlFor="sme">Email</Label>
                <Input id="sme" name="email" type="email" required autoComplete="email" />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Send sign-in link
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                We&apos;ll email you a secure link — no password needed.
              </p>
            </form>
          )}
          <p className="text-center text-sm text-muted-foreground">
            Forgot your password?{" "}
            <Link to="/auth" className="text-primary underline underline-offset-2">Reset it here</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
