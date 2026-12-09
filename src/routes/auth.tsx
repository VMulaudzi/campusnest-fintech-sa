import { createFileRoute, useNavigate, redirect, Link } from "@tanstack/react-router";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { fetchMyRoles, resolvePostAuthPath } from "@/lib/rbac";
import { useEffect, useState } from "react";
import { consumeApplyReturn, peekApplyReturn } from "@/lib/apply-return";
import {
  attemptsLeft,
  getLockoutState,
  lockoutMessage,
  recordLoginAttempt,
} from "@/lib/login-guard";
import {
  hasVerifiedFactor,
  mfaRequiredForRoles,
  needsChallenge,
  verifyExistingFactor,
} from "@/lib/mfa";
import { ShieldCheck } from "lucide-react";
import { SignUpPanel, isSignUpChoice, type SignUpChoice } from "@/components/signup-panel";
import { DemoLoginButtons } from "@/components/demo-login-buttons";

import { toast } from "sonner";

type AuthMode = "signin" | "signup";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { mode?: AuthMode; as?: SignUpChoice } => ({
    mode: search.mode === "signup" ? "signup" : undefined,
    as: isSignUpChoice(search.as) ? search.as : undefined,
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    // A session that still owes a second factor stays on this page for the challenge.
    if (data.session && !(await needsChallenge()))
      throw redirect({ to: await resolvePostAuthPath() });
  },
  head: () => ({
    meta: [
      { title: "Admin sign in — Grow-Link" },
      { name: "description", content: "Sign in to the Grow-Link admin platform." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

/** One page, two modes — the whole site links here for both sign in and sign up. */
function AuthTabs({ mode }: { mode: AuthMode }) {
  const base = "flex-1 rounded-md px-3 py-2 text-center text-sm font-medium transition-colors";
  return (
    <div
      className="mb-6 flex gap-1 rounded-lg border border-border bg-muted/40 p-1"
      role="tablist"
      aria-label="Sign in or create an account"
    >
      <Link
        to="/auth"
        search={{ mode: "signin" as const }}
        role="tab"
        aria-selected={mode === "signin"}
        className={`${base} ${mode === "signin" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
      >
        Sign in
      </Link>
      <Link
        to="/auth"
        search={{ mode: "signup" as const }}
        role="tab"
        aria-selected={mode === "signup"}
        className={`${base} ${mode === "signup" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
      >
        Create account
      </Link>
    </div>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const { mode, as: preselectedRole } = Route.useSearch();
  const [loading, setLoading] = useState(false);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [prefillEmail, setPrefillEmail] = useState("");
  /** Inline, screen-reader announced sign-in error (toasts alone are easy to miss). */
  const [formError, setFormError] = useState<string | null>(null);
  /** Set once the password is accepted but a 6-digit code is still outstanding. */
  const [challenge, setChallenge] = useState(false);
  const [code, setCode] = useState("");

  useEffect(() => {
    setReturnTo(peekApplyReturn());
    try {
      setPrefillEmail(window.localStorage.getItem("gl.signup.email") ?? "");
    } catch {
      /* private mode */
    }
    // Returning mid-challenge (refresh, back button) resumes the code step.
    void needsChallenge().then(setChallenge);
  }, []);

  /** Signed-in destination: back to the application they started, else their portal. */
  const afterSignIn = async () => {
    // A forced password change outranks any saved return path.
    const next = await resolvePostAuthPath();
    if (next === "/change-password") return next;
    // Console roles must have an authenticator app before they reach any data.
    const roles = await fetchMyRoles();
    if (mfaRequiredForRoles(roles) && !(await hasVerifiedFactor())) return "/security";
    return consumeApplyReturn() ?? next;
  };

  const handleOAuth = async (provider: "google" | "apple") => {
    setLoading(true);
    setFormError(null);
    const res = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: window.location.origin,
    });
    if (res.error) {
      setLoading(false);
      setFormError(res.error.message);
      toast.error(res.error.message);
      return;
    }
    if (res.redirected) return;
    navigate({ to: await afterSignIn() });
  };

  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email"));
    setLoading(true);
    setFormError(null);

    // Throttle first: refuse before the credentials ever leave the browser.
    const before = await getLockoutState(email);
    if (before.locked) {
      setLoading(false);
      const msg = lockoutMessage(before);
      setFormError(msg);
      toast.error(msg);
      return;
    }

    const { error } = await signInWithPasswordUnblocked(email, String(fd.get("password")));
    if (error) {
      await recordLoginAttempt(email, false, error.message);
      const after = await getLockoutState(email);
      setLoading(false);
      const left = attemptsLeft(after);
      const msg = after.locked
        ? lockoutMessage(after)
        : `${error.message}${left <= 2 ? ` You have ${left} attempt${left === 1 ? "" : "s"} left before this account is locked for 15 minutes.` : ""}`;
      setFormError(msg);
      toast.error(msg);
      return;
    }

    await recordLoginAttempt(email, true);

    if (await needsChallenge()) {
      setLoading(false);
      setChallenge(true);
      return;
    }
    setLoading(false);
    navigate({ to: await afterSignIn() });
  };

  const handleChallenge = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setFormError(null);
    try {
      await verifyExistingFactor(code);
      navigate({ to: await afterSignIn() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "That code could not be verified.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const cancelChallenge = async () => {
    await supabase.auth.signOut();
    setChallenge(false);
    setCode("");
    setFormError(null);
  };

  if (challenge) {
    return (
      <SiteLayout>
        <div className="gl-auth-page">
          <section className="gl-auth-copy">
            <p>[ TWO-STEP VERIFICATION ]</p>
            <h1>Secure<br /><span>identity.</span></h1>
            <p>Enter the current code from your authenticator app to finish signing in.</p>
          </section>
          <section className="gl-auth-form">
            <Card className="w-full border-0 bg-transparent shadow-none">
              <CardHeader className="px-0 pt-0 text-left">
                <span className="mb-4 grid h-12 w-12 place-items-center bg-[#BFFF00] text-[#0A1128]"><ShieldCheck className="h-6 w-6" /></span>
                <CardTitle className="font-sans text-2xl font-black uppercase">Two-step verification</CardTitle>
                <CardDescription>Enter the current 6-digit code.</CardDescription>
              </CardHeader>
              <CardContent className="px-0">
                <form onSubmit={handleChallenge} className="space-y-4">
                  <div role="alert" aria-live="assertive" className={formError ? "border border-destructive/40 bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground" : "sr-only"}>{formError ?? ""}</div>
                  <div><Label htmlFor="mfa-challenge">Authentication code</Label><Input id="mfa-challenge" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(ev) => setCode(ev.target.value)} className="mt-1 tracking-[0.4em]" required /></div>
                  <Button type="submit" className="gl-editorial-primary w-full" disabled={loading || code.replace(/\s/g, "").length < 6}>Verify and continue</Button>
                  <Button type="button" variant="ghost" className="w-full" onClick={() => void cancelChallenge()}>Use a different account</Button>
                </form>
              </CardContent>
            </Card>
          </section>
        </div>
      </SiteLayout>
    );
  }

  if (mode === "signup") {
    return (
      <SiteLayout>
        <div className="gl-auth-page">
          <section className="gl-auth-copy">
            <p>[ CREATE YOUR ACCOUNT ]</p>
            <h1>Choose your<br /><span>next step.</span></h1>
            <p>Join the ecosystem as a student, institution, funder or service provider.</p>
          </section>
          <section className="gl-auth-form">
            <AuthTabs mode="signup" />
            <SignUpPanel initialChoice={preselectedRole ?? null} />
          </section>
        </div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <div className="gl-auth-page">
        <section className="gl-auth-copy">
          <p>[ SECURE ACCOUNT ACCESS ]</p>
          <h1>One identity.<br /><span>Every pathway.</span></h1>
          <p>Students, institutions, funders and providers all sign in here — and continue to their own secure workspace.</p>
        </section>
        <section className="gl-auth-form">
          <Card className="w-full border-0 bg-transparent shadow-none">
            <CardHeader className="px-0 pt-0">
              <CardTitle className="font-sans text-2xl font-black uppercase">Sign in to Grow-Link</CardTitle>
              <CardDescription>Enter your credentials to continue.</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0 space-y-4">
            <AuthTabs mode="signin" />

            {returnTo ? (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                <p className="font-medium">Sign in to continue your accommodation application</p>
                <p className="mt-1 text-muted-foreground">
                  We'll take you straight back to the application form once you're in.
                </p>
              </div>
            ) : null}
            <div className="space-y-2">
              <Button
                variant="outline"
                className="w-full"
                disabled={loading}
                onClick={() => handleOAuth("google")}
              >
                Continue with Google
              </Button>
              <Button
                variant="outline"
                className="w-full"
                disabled={loading}
                onClick={() => handleOAuth("apple")}
              >
                Continue with Apple
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                New here? Continuing with Google or Apple creates your account.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> or{" "}
              <span className="h-px flex-1 bg-border" />
            </div>
            <form onSubmit={handleSignIn} className="space-y-3" noValidate={false}>
              <div
                role="alert"
                aria-live="assertive"
                className={
                  formError
                    ? "rounded-md border border-destructive/40 bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground"
                    : "sr-only"
                }
              >
                {formError ?? ""}
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  required
                  aria-required="true"
                  autoComplete="email"
                  aria-invalid={formError ? true : undefined}
                  aria-describedby="signin-help"
                  defaultValue={prefillEmail}
                  key={prefillEmail}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    to="/reset-password"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  aria-required="true"
                  autoComplete="current-password"
                  aria-invalid={formError ? true : undefined}
                  aria-describedby="signin-help"
                />
                <p id="signin-help" className="mt-1 text-xs text-muted-foreground">
                  Use the email address you registered with. Both fields are required.
                </p>
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                Sign in
              </Button>
            </form>

            <DemoLoginButtons />

            <p className="text-center text-sm text-muted-foreground">
              New here?{" "}
              <Link
                to="/auth"
                search={{ mode: "signup" as const }}
                className="text-primary underline underline-offset-2"
              >
                Create an account
              </Link>
            </p>
            <p className="text-center text-xs text-muted-foreground">
              <Link to="/" className="hover:text-foreground">
                ← Back to website
              </Link>
            </p>
          </CardContent>
        </Card>
        </section>
      </div>
    </SiteLayout>
  );
}
