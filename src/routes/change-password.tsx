import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { clearForcedPasswordChange, resolvePostAuthPath } from "@/lib/rbac";
import { useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, ShieldAlert } from "lucide-react";
import { PasswordStrengthMeter } from "@/components/password-strength-meter";
import { MIN_PASSWORD_LENGTH, assessPassword, passwordRejectionMessage } from "@/lib/password-policy";

export const Route = createFileRoute("/change-password")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    // Nothing to force — send them where they belong.
    if (data.user.user_metadata?.must_change_password !== true) {
      throw redirect({ to: await resolvePostAuthPath() });
    }
  },
  head: () => ({
    meta: [
      { title: "Choose a new password — Grow-Link" },
      {
        name: "description",
        content: "Your Grow-Link account was created with a temporary password. Set your own password to continue.",
      },
      { property: "og:title", content: "Choose a new password — Grow-Link" },
      { property: "og:description", content: "Replace your temporary Grow-Link password before continuing." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChangePasswordPage,
});

function ChangePasswordPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password"));
    const confirm = String(fd.get("confirm"));
    const strength = assessPassword(password);
    if (!strength.acceptable) return setError(strength.problem ?? "Please choose a stronger password.");
    if (password !== confirm) return setError("The two passwords don't match.");

    setError(null);
    setLoading(true);
    const { error: err } = await clearForcedPasswordChange(password);
    setLoading(false);
    if (err) {
      setError(passwordRejectionMessage(err));
      return;
    }
    toast.success("Password updated — welcome to Grow-Link.");
    navigate({ to: await resolvePostAuthPath() });
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  };

  return (
    <SiteLayout>
      <div className="mx-auto max-w-md px-4 py-16">
        <Card className="shadow-soft">
          <CardHeader className="text-center">
            <span className="mx-auto mb-2 rounded-full bg-primary/10 p-3 text-primary">
              <KeyRound className="h-6 w-6" />
            </span>
            <CardTitle className="font-serif text-2xl">Choose your own password</CardTitle>
            <CardDescription>
              Your account was set up with a temporary password (your student number or cell number). Please replace it
              before you continue.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <p className="text-muted-foreground">
                Temporary passwords are easy to guess. This step is required — you can't reach your portal until it's
                done.
              </p>
            </div>
            {error ? (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <form onSubmit={submit} className="space-y-3">
              <div>
                <Label htmlFor="password">New password</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete="new-password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                />
                <PasswordStrengthMeter password={pw} className="mt-2" />
              </div>

              <div>
                <Label htmlFor="confirm">Confirm new password</Label>
                <Input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save password and continue
              </Button>
            </form>
            <p className="text-center text-xs text-muted-foreground">
              <button type="button" onClick={signOut} className="hover:text-foreground hover:underline">
                Sign out instead
              </button>
            </p>
          </CardContent>
        </Card>
      </div>
    </SiteLayout>
  );
}
