import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { fetchMyRoles, mustChangePassword } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HeartHandshake } from "lucide-react";
import { toast } from "sonner";

const OFFICE_ROLES = ["alumni_officer", "university_staff", "campus_admin", "super_admin"];

export const Route = createFileRoute("/alumni-office-auth")({
  head: () => ({
    meta: [
      { title: "Graduate & Alumni Office sign in — Grow-Link" },
      {
        name: "description",
        content:
          "University graduate and alumni office staff sign in to manage graduates, partners, alumni messages, events and mentor matching.",
      },
      { property: "og:title", content: "Graduate & Alumni Office sign in — Grow-Link" },
      {
        property: "og:description",
        content: "Sign in to manage your institution's graduates, partners and alumni activity.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AlumniOfficeAuthPage,
});

function AlumniOfficeAuthPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    setLoading(true);
    setFormError(null);

    const { error } = await signInWithPasswordUnblocked(email, String(fd.get("password")));
    if (error) {
      setLoading(false);
      setFormError(error.message);
      toast.error(error.message);
      return;
    }

    const roles = await fetchMyRoles();
    if (!roles.some((r) => OFFICE_ROLES.includes(r))) {
      await supabase.auth.signOut();
      setLoading(false);
      const msg =
        "This account is not registered with a graduate and alumni office. Ask your university's Grow-Link administrator to add you.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setLoading(false);
    if (await mustChangePassword()) {
      navigate({ to: "/change-password" });
      return;
    }
    navigate({ to: "/admin/alumni-office" });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <HeartHandshake className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-xl">Graduate &amp; Alumni Office</CardTitle>
          <CardDescription>
            Sign in to manage your graduates and partners, message alumni about events and
            opportunities, and match mentors with students.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSignIn} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Work email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@university.ac.za"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </div>
            {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in…" : "Sign in to the Alumni Office"}
            </Button>
          </form>
          <div className="mt-4 space-y-1 text-center text-sm text-muted-foreground">
            <p>
              <Link to="/reset-password" className="text-primary underline underline-offset-2">
                Forgot your password?
              </Link>
            </p>
            <p>
              University Student Housing or finance staff?{" "}
              <Link to="/university-auth" className="text-primary underline underline-offset-2">
                University portal sign in
              </Link>
            </p>
            <p>
              An employer or funder partner?{" "}
              <Link to="/partner-portal" className="text-primary underline underline-offset-2">
                Partner portal sign in
              </Link>
            </p>
            <p>
              A graduate?{" "}
              <Link to="/auth" className="text-primary underline underline-offset-2">
                Use the main sign in
              </Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
