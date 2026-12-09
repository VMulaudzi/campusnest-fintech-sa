import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, ShieldCheck, ShieldAlert, Smartphone, Copy, Trash2 } from "lucide-react";
import { SiteLayout } from "@/components/site-layout";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyRoles } from "@/lib/rbac";
import {
  hasVerifiedFactor,
  mfaRequiredForRoles,
  removeAllFactors,
  startEnrolment,
  verifyCode,
} from "@/lib/mfa";

export const Route = createFileRoute("/security")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [
      { title: "Security settings — Grow-Link" },
      {
        name: "description",
        content:
          "Manage two-factor authentication and sign-in protection for your Grow-Link account.",
      },
      { property: "og:title", content: "Security settings — Grow-Link" },
      {
        property: "og:description",
        content: "Add an authenticator app to protect your Grow-Link account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityPage,
});

function SecurityPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [enrolled, setEnrolled] = useState(false);
  const [required, setRequired] = useState(false);
  const [setup, setSetup] = useState<{ factorId: string; qrCode: string; secret: string } | null>(
    null,
  );
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    const [verified, roles] = await Promise.all([hasVerifiedFactor(), fetchMyRoles()]);
    setEnrolled(verified);
    setRequired(mfaRequiredForRoles(roles));
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const begin = async () => {
    setError(null);
    setBusy(true);
    try {
      setSetup(await startEnrolment());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start two-factor setup.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setup) return;
    setError(null);
    setBusy(true);
    try {
      await verifyCode(setup.factorId, code);
      toast.success("Two-factor authentication is on.");
      setSetup(null);
      setCode("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code could not be verified.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    await removeAllFactors();
    setBusy(false);
    toast.info("Two-factor authentication removed.");
    await refresh();
  };

  return (
    <SiteLayout>
      <div className="mx-auto max-w-2xl px-4 py-10">
        <BackButton fallbackTo="/start" className="mb-4" />
        <h1 className="font-serif text-3xl font-semibold">Security</h1>
        <p className="mt-1 text-muted-foreground">
          Protect your account with a second step at sign-in. We never store the code — it lives
          only in your authenticator app.
        </p>

        <Card className="mt-6 shadow-soft">
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-primary/10 p-2.5 text-primary">
                <Smartphone className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <CardTitle className="flex items-center gap-2">
                  Authenticator app
                  {loading ? null : enrolled ? (
                    <Badge className="gap-1">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> On
                    </Badge>
                  ) : (
                    <Badge variant="outline">Off</Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Google Authenticator, Microsoft Authenticator, 1Password or Authy.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking your account…
              </p>
            ) : (
              <>
                {required && !enrolled && (
                  <Alert variant="destructive">
                    <ShieldAlert className="h-4 w-4" aria-hidden />
                    <AlertTitle>Required for your role</AlertTitle>
                    <AlertDescription>
                      Admin and accommodation provider accounts can change student, allocation and
                      financial records, so two-factor authentication is compulsory.
                    </AlertDescription>
                  </Alert>
                )}

                {error && (
                  <Alert variant="destructive" role="alert">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                {enrolled && !setup && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => void begin()} disabled={busy}>
                      Replace authenticator
                    </Button>
                    {!required && (
                      <Button variant="ghost" onClick={() => void turnOff()} disabled={busy}>
                        <Trash2 className="mr-2 h-4 w-4" aria-hidden /> Turn off
                      </Button>
                    )}
                  </div>
                )}

                {!enrolled && !setup && (
                  <Button onClick={() => void begin()} disabled={busy}>
                    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                    Set up two-factor authentication
                  </Button>
                )}

                {setup && (
                  <form onSubmit={confirm} className="space-y-4">
                    <ol className="list-decimal space-y-3 pl-5 text-sm">
                      <li>Open your authenticator app and choose “Scan QR code”.</li>
                      <li>
                        Scan this code:
                        <div className="mt-2 w-fit rounded-lg border border-border bg-card p-3">
                          <img
                            src={setup.qrCode}
                            alt="QR code for two-factor setup"
                            className="h-44 w-44"
                          />
                        </div>
                      </li>
                      <li>
                        Can’t scan? Enter this key manually:
                        <div className="mt-2 flex items-center gap-2">
                          <code className="rounded bg-muted px-2 py-1 text-xs tracking-widest">
                            {setup.secret}
                          </code>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              void navigator.clipboard.writeText(setup.secret);
                              toast.success("Setup key copied.");
                            }}
                            aria-label="Copy two-factor setup key"
                          >
                            <Copy className="h-4 w-4" aria-hidden />
                          </Button>
                        </div>
                      </li>
                    </ol>
                    <div>
                      <Label htmlFor="mfa-code">Enter the 6-digit code from your app</Label>
                      <Input
                        id="mfa-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        className="mt-1 max-w-[10rem] tracking-[0.4em]"
                        required
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button type="submit" disabled={busy || code.replace(/\s/g, "").length < 6}>
                        {busy ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                        ) : null}
                        Confirm and turn on
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setSetup(null)}
                        disabled={busy}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="mt-4 shadow-soft">
          <CardHeader>
            <CardTitle className="text-base">Other protections already active</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              • Passwords are checked against known data breaches and must meet our strength rules.
            </p>
            <p>
              • Sign-in is blocked for 15 minutes after 5 failed attempts, and admins are alerted.
            </p>
            <p>• You are signed out automatically after 30 minutes of inactivity.</p>
            <p>• Temporary passwords issued in bulk must be replaced at first sign-in.</p>
          </CardContent>
        </Card>

        <div className="mt-6">
          <Button variant="outline" onClick={() => navigate({ to: "/start" })}>
            Done
          </Button>
        </div>
      </div>
    </SiteLayout>
  );
}
