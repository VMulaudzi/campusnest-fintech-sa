import { useNavigate, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { resolvePostAuthPath } from "@/lib/rbac";
import { useEffect, useRef, useState } from "react";
import { PasswordStrengthMeter } from "@/components/password-strength-meter";
import { MIN_PASSWORD_LENGTH, assessPassword } from "@/lib/password-policy";
import { toast } from "sonner";
import {
  GraduationCap,
  Building2,
  Wallet,
  Home,
  Compass,
  ArrowLeft,
  Check,
  Loader2,
  MailCheck,
  KeyRound,
  Timer,
  RotateCw,
} from "lucide-react";

import { peekApplyReturn } from "@/lib/apply-return";
import { REQUIRE_EMAIL_VERIFICATION, signupSuccessMessage } from "@/lib/email-verification";
import { recordConsent } from "@/lib/consent";

/** The five audiences that can self-register. */
type Choice = "student" | "graduate" | "university" | "funder" | "provider";

type Meta = {
  title: string;
  blurb: string;
  icon: React.ComponentType<{ className?: string }>;
  orgLabel?: string;
  /** What the account unlocks straight after sign-up. */
  lands: string;
};

const CHOICES: Record<Choice, Meta> = {
  student: {
    title: "Student needing accommodation",
    blurb:
      "Registered at a university and looking for a managed room, maintenance support and funding.",
    icon: GraduationCap,
    lands: "Student Living portal",
  },
  graduate: {
    title: "Student or graduate exploring opportunities",
    blurb: "Bursaries, internships, learnerships, graduate programmes, jobs and the career coach.",
    icon: Compass,
    lands: "Grow-Link Nexus",
  },
  university: {
    title: "University / institution staff",
    blurb: "Approve applications, assess accreditation and coordinate housing for your students.",
    icon: Building2,
    orgLabel: "Institution name",
    lands: "Institution console",
  },
  funder: {
    title: "Bursary funder",
    blurb:
      "Track student funding, approve disbursements and monitor spend with a full audit trail.",
    icon: Wallet,
    orgLabel: "Organisation name",
    lands: "Grow-Link Pay dashboard",
  },
  provider: {
    title: "Accommodation provider",
    blurb: "List accredited residences, upload photos, manage rooms, leases and maintenance.",
    icon: Home,
    orgLabel: "Company name",
    lands: "Accommodation Portal",
  },
};

/** Maps the chooser option onto the role the signup trigger understands. */
const ROLE_REQUESTED: Record<Choice, string> = {
  student: "student",
  graduate: "student",
  university: "university",
  funder: "funder",
  provider: "provider",
};

/** Turns raw auth errors into copy a first-time signer-upper can act on. */
function signUpErrorMessage(error: { message?: string; code?: string; status?: number }): string {
  const raw = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  if (code === "weak_password" || raw.includes("weak") || raw.includes("pwned")) {
    return "That password appears in known data breaches. Please choose a longer, unique password (8+ characters, mix letters, numbers and a symbol).";
  }
  if (raw.includes("at least") && raw.includes("characters")) {
    return "Your password is too short — use at least 8 characters.";
  }
  if (
    code === "user_already_exists" ||
    raw.includes("already registered") ||
    raw.includes("already been registered")
  ) {
    return "An account with this email already exists. Please sign in instead, or reset your password.";
  }
  if (raw.includes("invalid") && raw.includes("email")) {
    return "That email address doesn't look valid. Please check and try again.";
  }
  if (
    error.status === 429 ||
    raw.includes("rate limit") ||
    raw.includes("only request this after")
  ) {
    return "Too many attempts right now. Please wait a minute and try again.";
  }
  if (raw.includes("signups not allowed") || raw.includes("signup is disabled")) {
    return "Sign-ups are temporarily closed. Please contact support@grow-link.co.za.";
  }
  return error.message || "We couldn't create your account. Please try again.";
}

/**
 * Seconds we must wait before retrying, when the backend throttled us.
 * Supabase says "For security purposes, you can only request this after 42 seconds."
 * Returns null when the error isn't a rate-limit.
 */
export function rateLimitSeconds(
  error: { message?: string; code?: string; status?: number } | null | undefined,
): number | null {
  if (!error) return null;
  const raw = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const throttled =
    error.status === 429 ||
    code.includes("rate_limit") ||
    code === "over_email_send_rate_limit" ||
    raw.includes("rate limit") ||
    raw.includes("only request this after") ||
    raw.includes("too many requests");
  if (!throttled) return null;
  const match = raw.match(/after (\d+) second/);
  const seconds = match ? Number(match[1]) : 60;
  return Math.max(1, Math.min(seconds, 3600));
}

/** Exact backend reason, so a failing sign-up can always be diagnosed (and reported to support). */

function backendDetail(error: unknown): string {
  if (!error) return "Unknown error";
  const e = error as {
    message?: string;
    code?: string;
    status?: number;
    name?: string;
    details?: string;
    hint?: string;
  };
  const parts = [
    e.status ? `HTTP ${e.status}` : null,
    e.code ? `code: ${e.code}` : null,
    e.name && !e.code ? `type: ${e.name}` : null,
    e.message ? `message: ${e.message}` : String(error),
    e.details ? `details: ${e.details}` : null,
    e.hint ? `hint: ${e.hint}` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

export type SignUpChoice = Choice;

/** Only accept a preselected role we actually offer. */
export function isSignUpChoice(value: unknown): value is Choice {
  return typeof value === "string" && value in CHOICES;
}

export function SignUpPanel({ initialChoice }: { initialChoice?: Choice | null } = {}) {
  const navigate = useNavigate();
  const [choice, setChoice] = useState<Choice | null>(initialChoice ?? null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ friendly: string; detail: string } | null>(null);
  const [success, setSuccess] = useState<{
    email: string;
    needsConfirm: boolean;
    lands: string;
  } | null>(null);
  const applyReturn = typeof window === "undefined" ? null : peekApplyReturn();

  const [universityId, setUniversityId] = useState("");
  const [campusId, setCampusId] = useState("");
  /** "Add my institution" — students whose university isn't listed yet. */
  const [addingInstitution, setAddingInstitution] = useState(false);
  const [newInstitution, setNewInstitution] = useState("");
  const [newInstitutionProvince, setNewInstitutionProvince] = useState("");
  const [savingInstitution, setSavingInstitution] = useState(false);
  /** Kept in sync with the email field so a failed sign-up can offer a one-click password reset. */
  const [emailValue, setEmailValue] = useState("");
  const [passwordValue, setPasswordValue] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [resetting, setResetting] = useState(false);
  /** Epoch ms when the backend throttle lifts, plus a ticking countdown. */
  const [throttleUntil, setThrottleUntil] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [dataSharingConsent, setDataSharingConsent] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!throttleUntil) return setSecondsLeft(0);
    const tick = () => {
      const left = Math.ceil((throttleUntil - Date.now()) / 1000);
      if (left <= 0) {
        setSecondsLeft(0);
        setThrottleUntil(null);
      } else {
        setSecondsLeft(left);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [throttleUntil]);

  const throttled = secondsLeft > 0;
  const countdownLabel =
    secondsLeft >= 60
      ? `${Math.floor(secondsLeft / 60)}m ${String(secondsLeft % 60).padStart(2, "0")}s`
      : `${secondsLeft}s`;

  /** Records a throttle window from any auth error; returns true when it was a rate-limit. */
  const noteThrottle = (
    error: { message?: string; code?: string; status?: number } | null | undefined,
  ) => {
    const wait = rateLimitSeconds(error);
    if (wait == null) return false;
    setThrottleUntil(Date.now() + wait * 1000);
    return true;
  };

  const retryNow = () => {
    if (throttled || loading) return;
    setFailure(null);
    formRef.current?.requestSubmit();
  };

  const sendReset = async () => {
    const email = emailValue.trim();
    if (!email) {
      return toast.error("Enter your email above first, then tap “Send reset link”.");
    }
    setResetting(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setResetting(false);
    if (error) {
      noteThrottle(error);
      return toast.error(error.message);
    }
    setResetSent(true);
    toast.success(`Password reset link sent to ${email}.`);
  };

  const unis = useQuery({
    queryKey: ["signup-universities"],
    queryFn: async () =>
      (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });
  const campuses = useQuery({
    queryKey: ["signup-campuses", universityId],
    enabled: !!universityId,
    queryFn: async () =>
      (
        await supabase
          .from("campuses")
          .select("id, name")
          .eq("university_id", universityId)
          .order("name")
      ).data ?? [],
  });

  /**
   * Students whose institution isn't listed can add it themselves. The database
   * helper reuses an existing match (case-insensitive) and otherwise stores the
   * new institution flagged as unverified for admin review.
   */
  const addInstitution = async () => {
    const name = newInstitution.trim();
    if (name.length < 3)
      return toast.error("Enter the full name of your institution (at least 3 characters).");
    setSavingInstitution(true);
    const { data, error } = await supabase.rpc("request_new_institution", {
      _name: name,
      _province: newInstitutionProvince.trim() || undefined,
      _institution_type: "university",
    });
    setSavingInstitution(false);
    if (error || !data) {
      return toast.error("We couldn't add that institution", {
        description: error?.message ?? "Please try again.",
      });
    }
    await unis.refetch();
    setUniversityId(data as string);
    setCampusId("");
    setAddingInstitution(false);
    setNewInstitution("");
    setNewInstitutionProvince("");
    toast.success(`${name} added`, {
      description: "It's pending verification by our team, but you can continue signing up.",
    });
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!choice) return;
    const meta = CHOICES[choice];
    const fd = new FormData(e.currentTarget);

    if (choice === "student" && !universityId) {
      return toast.error("Please choose the institution you're registered at.");
    }
    if (!dataSharingConsent) {
      return toast.error("Please agree to the data sharing terms before creating an account.");
    }
    if (throttled) {
      return toast.error(`Please wait ${countdownLabel} before trying again.`);
    }

    setLoading(true);
    setFailure(null);
    const fullName = String(fd.get("full_name") ?? "");
    const isStudent = choice === "student" || choice === "graduate";
    const studentType = choice === "student" ? "resident" : "public";

    const fail = (friendly: string, raw: unknown, stage: string) => {
      setLoading(false);
      const detail = `${stage} — ${backendDetail(raw)}`;
      setFailure({ friendly, detail });
      noteThrottle(raw as { message?: string; code?: string; status?: number });
      toast.error(friendly, { description: detail });
      console.error("[signup]", stage, raw);
    };

    // Enforce the shared strength rules before the network round-trip.
    const strength = assessPassword(String(fd.get("password")), [
      String(fd.get("email")).split("@")[0] ?? "",
    ]);
    if (!strength.acceptable) {
      fail(
        strength.problem ?? "Please choose a stronger password.",
        strength.problem ?? "weak password",
        "password",
      );
      return;
    }

    let signUpData: Awaited<ReturnType<typeof supabase.auth.signUp>>["data"] | null = null;
    try {
      const res = await supabase.auth.signUp({
        email: String(fd.get("email")),
        password: String(fd.get("password")),
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            full_name: fullName,
            organization_name: meta.orgLabel ? String(fd.get("organization_name") ?? "") : "",
            role_requested: ROLE_REQUESTED[choice],
            student_type: isStudent ? studentType : null,
            university_id: choice === "student" ? universityId : null,
            campus_id: choice === "student" ? campusId || null : null,
          },
        },
      });
      if (res.error)
        return fail(signUpErrorMessage(res.error), res.error, "Account creation (auth)");
      signUpData = res.data;
    } catch (err) {
      return fail(
        "We couldn't reach the sign-up service. Check your connection and try again.",
        err,
        "Account creation (network)",
      );
    }

    if (isStudent && signUpData?.session?.user) {
      const { error: profileError } = await supabase.from("student_profiles").upsert(
        {
          user_id: signUpData.session.user.id,
          full_name: fullName,
          student_type: studentType,
          university_id: choice === "student" ? universityId || null : null,
          campus_id: choice === "student" ? campusId || null : null,
        },
        { onConflict: "user_id" },
      );
      if (profileError) {
        return fail(
          "Your account was created but we couldn't save your student profile. Finish setup in onboarding.",
          profileError,
          "Student profile save",
        );
      }
    }

    if (signUpData?.session?.user) {
      try {
        await recordConsent(signUpData.session.user.id, "data_sharing", {
          userAgent: navigator.userAgent,
        });
      } catch (err) {
        console.error("[signup] consent recording failed", err);
      }
    }

    const email = String(fd.get("email"));
    try {
      window.localStorage.setItem("gl.signup.email", email);
    } catch {
      /* private mode — the sign-in form just won't be prefilled */
    }
    setLoading(false);

    if (!signUpData?.session) {
      const needsConfirm = REQUIRE_EMAIL_VERIFICATION;
      toast.success(signupSuccessMessage(true));
      return setSuccess({ email, needsConfirm, lands: meta.lands });
    }

    toast.success(`Welcome to Grow-Link. Let's set up your ${meta.lands}.`);
    setSuccess({ email, needsConfirm: false, lands: meta.lands });
  };

  if (success) {
    const step3 = applyReturn
      ? "We take you straight back to your accommodation application form."
      : `We open your ${success.lands}.`;
    return (
      <>
        <div className="mx-auto max-w-xl px-4 py-16">
          <Card className="shadow-soft">
            <CardHeader className="text-center">
              <span className="mx-auto mb-2 rounded-full bg-primary/10 p-3 text-primary">
                <MailCheck className="h-7 w-7" />
              </span>
              <CardTitle className="font-serif text-2xl">Your account is created</CardTitle>
              <CardDescription>
                {success.needsConfirm
                  ? `We sent a confirmation link to ${success.email}. Confirm it, then sign in below.`
                  : `You're all set as ${success.email}.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ol className="space-y-2 text-sm">
                {(success.needsConfirm
                  ? [
                      "Open the confirmation email and click the link.",
                      "Sign in with your email and password.",
                      step3,
                    ]
                  : ["Sign in with your email and password.", step3]
                ).map((line, i) => (
                  <li key={line} className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">
                      {i + 1}
                    </span>
                    <span className="text-muted-foreground">{line}</span>
                  </li>
                ))}
              </ol>
              {applyReturn ? (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                  We've saved your place in the accommodation application — signing in returns you
                  to the form.
                </div>
              ) : null}
              <Button className="w-full" onClick={() => navigate({ to: "/auth" })}>
                Continue to sign in
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Wrong email?{" "}
                <button
                  type="button"
                  className="text-primary underline underline-offset-2"
                  onClick={() => setSuccess(null)}
                >
                  Sign up again
                </button>
              </p>
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="mb-8 text-center">
          <h1 className="font-serif text-3xl font-semibold sm:text-4xl">
            Create your Grow-Link account
          </h1>
          <p className="mt-2 text-muted-foreground">
            One sign-up for everyone — tell us how you'll use Grow-Link and we'll open the right
            portal.
          </p>
        </div>

        {!choice ? (
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="font-serif text-xl">Who are you signing up as?</CardTitle>
              <CardDescription>You can only see the portal that matches your role.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {(Object.keys(CHOICES) as Choice[]).map((key) => {
                const meta = CHOICES[key];
                const Icon = meta.icon;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChoice(key)}
                    className="flex items-start gap-3 rounded-lg border border-border bg-background p-4 text-left transition hover:border-primary hover:bg-muted/40"
                  >
                    <span className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="flex-1">
                      <span className="block font-medium">{meta.title}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">{meta.blurb}</span>
                      <span className="mt-1 block text-xs text-primary">Opens: {meta.lands}</span>
                    </span>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        ) : (
          <Card className="shadow-soft">
            <CardHeader>
              <button
                type="button"
                onClick={() => setChoice(null)}
                className="mb-2 inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Change account type
              </button>
              <CardTitle className="font-serif text-xl">{CHOICES[choice].title}</CardTitle>
              <CardDescription className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-primary" /> After sign-up you'll land in the{" "}
                {CHOICES[choice].lands}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {choice === "student" && (
                <div className="mb-5 grid gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2">
                  <div>
                    <Label>University / institution</Label>
                    <Select
                      value={universityId}
                      onValueChange={(v) => {
                        setUniversityId(v);
                        setCampusId("");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select institution" />
                      </SelectTrigger>
                      <SelectContent>
                        {(unis.data ?? []).map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Campus</Label>
                    <Select value={campusId} onValueChange={setCampusId} disabled={!universityId}>
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            universityId ? "Select campus" : "Choose an institution first"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(campuses.data ?? []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {addingInstitution ? (
                    <div className="grid gap-2 rounded-md border border-dashed border-primary/40 bg-background p-3 sm:col-span-2">
                      <Label htmlFor="new-institution">Add your institution</Label>
                      <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
                        <Input
                          id="new-institution"
                          value={newInstitution}
                          onChange={(e) => setNewInstitution(e.target.value)}
                          placeholder="e.g. Boland TVET College"
                          maxLength={120}
                        />
                        <Input
                          value={newInstitutionProvince}
                          onChange={(e) => setNewInstitutionProvince(e.target.value)}
                          placeholder="Province (optional)"
                          maxLength={60}
                          aria-label="Province"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={addInstitution}
                          disabled={savingInstitution}
                        >
                          {savingInstitution ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : null}
                          {savingInstitution ? "Adding…" : "Add institution"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setAddingInstitution(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        New institutions are added straight away and reviewed by our team
                        afterwards. You can carry on with your sign-up immediately.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground sm:col-span-2">
                      Can't see your institution?{" "}
                      <button
                        type="button"
                        onClick={() => setAddingInstitution(true)}
                        className="font-medium text-primary underline underline-offset-2"
                      >
                        Add it here
                      </button>{" "}
                      and continue signing up.
                    </p>
                  )}
                </div>
              )}

              {failure ? (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
                >
                  <p className="font-medium text-destructive">{failure.friendly}</p>
                  <p className="mt-1 break-words font-mono text-xs text-muted-foreground">
                    Exact reason from our backend: {failure.detail}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    If this keeps happening, send that line to support@grow-link.co.za.
                  </p>

                  <div className="mt-3 rounded-md border border-border bg-background p-3">
                    <p className="text-sm font-medium">
                      Already have an account? Reset your password
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {resetSent
                        ? `We emailed a reset link to ${emailValue}. Open it to choose a new password, then sign in.`
                        : "If this email was used before, sign-up will keep failing. Send yourself a reset link instead."}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={sendReset}
                        disabled={resetting || throttled}
                      >
                        {resetting ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <KeyRound className="mr-2 h-4 w-4" />
                        )}
                        {resetSent ? "Resend password link" : "Forgot password — send reset link"}
                      </Button>
                      <Button type="button" size="sm" variant="outline" asChild>
                        <Link to="/auth">Go to sign in</Link>
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              {throttled ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
                >
                  <p className="flex items-center gap-2 font-medium">
                    <Timer className="h-4 w-4" /> Too many attempts — try again in {countdownLabel}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Our security throttle limits how often accounts and emails can be requested. The
                    retry button unlocks automatically when the timer reaches zero.
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-warning/20">
                    <div
                      className="h-full bg-warning transition-all duration-1000 ease-linear"
                      style={{ width: `${Math.min(100, Math.max(0, (secondsLeft / 60) * 100))}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {failure && !throttled ? (
                <div className="mb-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={retryNow}
                    disabled={loading}
                  >
                    <RotateCw className="mr-2 h-4 w-4" /> Retry sign-up
                  </Button>
                </div>
              ) : null}

              <form ref={formRef} onSubmit={submit} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="full_name">Full name</Label>
                    <Input id="full_name" name="full_name" required />
                  </div>
                  {CHOICES[choice].orgLabel ? (
                    <div>
                      <Label htmlFor="organization_name">{CHOICES[choice].orgLabel}</Label>
                      <Input id="organization_name" name="organization_name" required />
                    </div>
                  ) : null}
                  <div>
                    <Label htmlFor="email">
                      {CHOICES[choice].orgLabel ? "Work email" : "Email"}
                    </Label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      required
                      value={emailValue}
                      onChange={(e) => {
                        setEmailValue(e.target.value);
                        setResetSent(false);
                      }}
                    />
                  </div>
                  <div>
                    <Label htmlFor="password">Password</Label>
                    <Input
                      id="password"
                      name="password"
                      type="password"
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      autoComplete="new-password"
                      aria-describedby="password-help"
                      value={passwordValue}
                      onChange={(e) => setPasswordValue(e.target.value)}
                    />
                    <PasswordStrengthMeter
                      password={passwordValue}
                      context={[emailValue.split("@")[0] ?? "", "growlink"]}
                      className="mt-2"
                    />
                    <p id="password-help" className="mt-1 text-xs text-muted-foreground">
                      For your safety we also block passwords found in known data breaches.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/20 p-3">
                  <Checkbox
                    id="data_sharing_consent"
                    checked={dataSharingConsent}
                    onCheckedChange={(checked) => setDataSharingConsent(checked === true)}
                    aria-describedby="consent-description"
                  />
                  <label
                    htmlFor="data_sharing_consent"
                    className="text-xs leading-relaxed text-muted-foreground"
                  >
                    I agree that Grow-Link may share my information with third parties — such as
                    accommodation providers, universities, bursary funders, and employers — for
                    matching, verification, and decision-making purposes. I have read the{" "}
                    <Link
                      to="/terms-of-use"
                      target="_blank"
                      className="text-primary underline underline-offset-2"
                    >
                      Terms of Use
                    </Link>{" "}
                    and{" "}
                    <Link
                      to="/privacy-policy"
                      target="_blank"
                      className="text-primary underline underline-offset-2"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </label>
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading || throttled || !dataSharingConsent}
                >
                  {loading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : throttled ? (
                    <Timer className="mr-2 h-4 w-4" />
                  ) : null}
                  {throttled ? `Retry in ${countdownLabel}` : "Create account"}
                </Button>

                {CHOICES[choice].orgLabel ? (
                  <p className="text-xs text-muted-foreground">
                    Institution, funder and provider accounts start with limited access — an admin
                    reviews and expands your permissions.
                  </p>
                ) : null}
              </form>
            </CardContent>
          </Card>
        )}

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Already have an account?{" "}
          <Link to="/auth" className="text-primary underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </div>
    </>
  );
}
