import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { fetchMyRoles } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { GraduationCap } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/university-auth")({
  head: () => ({
    meta: [
      { title: "University portal sign in — Grow-Link" },
      {
        name: "description",
        content:
          "Sign in to the Grow-Link University portal for Student Housing, accreditation, leases, funding and opportunities at your institution.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UniversityAuthPage,
});

function UniversityAuthPage() {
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
    if (!roles.includes("university_staff")) {
      await supabase.auth.signOut();
      setLoading(false);
      const msg =
        "This account is not registered as university staff. Contact Grow-Link to link your institution.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setLoading(false);
    navigate({ to: "/admin/university-portal" });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <GraduationCap className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-xl">University portal</CardTitle>
          <CardDescription>
            Sign in with your university staff account to manage residences, accreditation, leases,
            funding and opportunities.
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
              {loading ? "Signing in…" : "Sign in to the University portal"}
            </Button>
          </form>
          <div className="mt-5">
            <DemoLoginButtons />
          </div>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Not university staff?{" "}
            <Link to="/auth" className="text-primary underline underline-offset-2">
              Use the main sign in
            </Link>
          </p>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Graduate &amp; alumni office?{" "}
            <Link to="/alumni-office-auth" className="text-primary underline underline-offset-2">
              Alumni Office sign in
            </Link>
          </p>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Staff reporting a repair, or maintenance team?{" "}
            <Link to="/campus-repairs" className="text-primary underline underline-offset-2">
              Campus repairs sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
