import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { assuranceLevel, verifyExistingFactor } from "@/lib/mfa";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Reset your password — Grow-Link" },
      { name: "description", content: "Set a new password for your Grow-Link account and get back to your application." },
      { property: "og:title", content: "Reset your password — Grow-Link" },
      { property: "og:description", content: "Choose a new password for your Grow-Link account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [loading, setLoading] = useState(false);
  /** True when the account uses an authenticator app and the code is still owed. */
  const [needsCode, setNeedsCode] = useState(false);
  /** True once a new password has been saved — the page then shows a confirmation instead of the form. */
  const [saved, setSaved] = useState(false);
  /** A recovery link puts a session in place; without one we can only offer to resend. */
  const [hasRecovery, setHasRecovery] = useState<boolean | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setHasRecovery(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      setHasRecovery((prev) => prev || Boolean(data.session) || hash.includes("type=recovery"));
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Accounts with two-step sign-in must enter their authenticator code before
  // the password can change — a reset link alone only proves email access.
  useEffect(() => {
    if (!hasRecovery) return;
    assuranceLevel().then(({ current, next }) => {
      setNeedsCode(next === "aal2" && current !== "aal2");
    });
  }, [hasRecovery]);

  const setPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password"));
    const code = String(fd.get("code") ?? "").trim();
    setLoading(true);
    try {
      // The reset link's session may be gone (link reused, expired, or the
      // tab was signed out). Fail softly: switch to the resend form.
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        setHasRecovery(false);
        toast.error("This reset link has expired or was already used. Send yourself a fresh one below.");
        return;
      }
      const { current, next } = await assuranceLevel();
      if (next === "aal2" && current !== "aal2") {
        setNeedsCode(true);
        if (!code) {
          toast.error("Enter the 6-digit code from your authenticator app.");
          return;
        }
        await verifyExistingFactor(code);
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (error.code === "insufficient_aal") {
          setNeedsCode(true);
          toast.error("Enter the 6-digit code from your authenticator app, then save again.");
        } else if (error.code === "weak_password" || /weak|easy to guess/i.test(error.message)) {
          toast.error("That password is too common. Choose a longer, unique one.");
        } else if (error.code === "same_password") {
          toast.error("Choose a password different from your current one.");
        } else {
          toast.error(error.message);
        }
        return;
      }
      toast.success("Password updated — you're signed in.");
      setSaved(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your password.");
    } finally {
      setLoading(false);
    }
  };

  const resend = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(String(fd.get("email")), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success("Reset link sent — check your inbox.");
  };

  if (saved) {
    return (
      <SiteLayout>
        <div className="mx-auto max-w-md px-4 py-16">
          <Card className="shadow-soft">
            <CardHeader className="text-center">
              <span className="mx-auto mb-2 rounded-full bg-primary/10 p-3 text-primary">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <CardTitle className="font-serif text-2xl">Password updated</CardTitle>
              <CardDescription>
                Your new password is saved. Use it the next time you sign in to Grow-Link.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button className="w-full" asChild>
                <Link to="/auth">Go to sign in</Link>
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                This device is still signed in, so you'll go straight to your portal.
              </p>
              <p className="text-center text-xs text-muted-foreground">
                <Link to="/" className="hover:text-foreground">← Back to home</Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <div className="mx-auto max-w-md px-4 py-16">
        <Card className="shadow-soft">
          <CardHeader className="text-center">
            <span className="mx-auto mb-2 rounded-full bg-primary/10 p-3 text-primary">
              <KeyRound className="h-6 w-6" />
            </span>
            <CardTitle className="font-serif text-2xl">Reset your password</CardTitle>
            <CardDescription>
              {hasRecovery === false
                ? "This reset link has expired or was already used. Send yourself a fresh one below."
                : "Choose a new password — at least 8 characters, not one used on other sites."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {hasRecovery === false ? (
              <form onSubmit={resend} className="space-y-3">
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" name="email" type="email" required />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Send a new reset link
                </Button>
              </form>
            ) : (
              <form onSubmit={setPassword} className="space-y-3">
                <div>
                  <Label htmlFor="password">New password</Label>
                  <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
                </div>
                {needsCode ? (
                  <div>
                    <Label htmlFor="code">Authenticator code</Label>
                    <Input
                      id="code"
                      name="code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9 ]{6,7}"
                      maxLength={7}
                      placeholder="123 456"
                      required
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Your account uses two-step sign-in. Enter the 6-digit code from your authenticator app.
                    </p>
                  </div>
                ) : null}
                <Button type="submit" className="w-full" disabled={loading || hasRecovery === null}>
                  {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save new password
                </Button>
              </form>
            )}
            <p className="text-center text-xs text-muted-foreground">
              <Link to="/auth" className="hover:text-foreground">← Back to sign in</Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </SiteLayout>
  );
}
