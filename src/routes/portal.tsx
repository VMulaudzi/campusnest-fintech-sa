import { createFileRoute, Outlet, Link, useRouter, useNavigate, useRouterState, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/back-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, LogOut, GraduationCap, ShieldAlert } from "lucide-react";
import { BRAND_LOGO_URL } from "@/lib/brand";
import {
  PORTAL_ROLES,
  PERSONA_LABELS,
  canOpenPortalArea,
  fetchMyRoles,
  landingPathForRoles,
  logAccessDenied,
  resolvePersona,
  type AppRole,
  type PortalArea,
} from "@/lib/rbac";
import { trackApplySignInRequired } from "@/lib/apply-tracking";
import { hasCurrentStudentConsent } from "@/lib/consent";

/** Portal nav — each entry is only rendered when the persona may open it. */
const PORTAL_NAV: Array<{ to: string; label: string; area: PortalArea }> = [
  { to: "/portal/dashboard", label: "My progress", area: "home" },
  { to: "/portal/safety", label: "Emergency button", area: "maintenance" },
  { to: "/portal/assistant", label: "AI Housing Officer", area: "home" },
  { to: "/portal/home", label: "My residence", area: "maintenance" },
  { to: "/portal/housing", label: "Student Housing", area: "housing" },
  { to: "/portal/nexus", label: "Nexus", area: "nexus" },
  { to: "/portal/reports", label: "Reports", area: "reports" },
  { to: "/portal/bursary", label: "Bursary", area: "bursary" },
  { to: "/portal/pay", label: "Grow-Link Pay", area: "pay" },
  { to: "/portal/funding", label: "My funding", area: "pay" },
  { to: "/portal/maintenance", label: "Maintenance", area: "maintenance" },
  { to: "/portal/internet", label: "Internet speed", area: "internet" },
  { to: "/portal/transport", label: "Bus schedule", area: "maintenance" },
  { to: "/portal/cleaning", label: "Cleaning", area: "maintenance" },
  { to: "/portal/lease", label: "Lease & rules", area: "lease" },
  { to: "/portal/thrive", label: "Thrive check-in", area: "thrive" },
  { to: "/portal/privacy", label: "My privacy", area: "home" },
];

const PATH_TO_AREA: Record<string, PortalArea> = {
  "": "home",
  home: "maintenance",
  assistant: "home",
  housing: "housing",
  nexus: "nexus",
  reports: "reports",
  bursary: "bursary",
  pay: "pay",
  funding: "pay",
  maintenance: "maintenance",
  internet: "internet",
  transport: "maintenance",
  cleaning: "maintenance",
  safety: "maintenance",
  lease: "lease",
  thrive: "thrive",
};



export const Route = createFileRoute("/portal")({
  ssr: false,
  beforeLoad: async () => {
    // Bulk-provisioned accounts must swap their temporary password first.
    const { data } = await supabase.auth.getUser();
    if (data.user?.user_metadata?.must_change_password === true) throw redirect({ to: "/change-password" });
  },
  head: () => ({
    meta: [
      { title: "Student portal — Grow-Link" },
      { name: "description", content: "Sign in to view and download your room verification reports." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PortalLayout,
});


function PortalLayout() {
  const router = useRouter();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [studentType, setStudentType] = useState<string | null>(null);
  const [isContractor, setIsContractor] = useState(false);
  const [consentOk, setConsentOk] = useState<boolean | null>(null);
  useEffect(() => {
    const onSaved = () => setConsentOk(true);
    window.addEventListener("growlink:consent-saved", onSaved);
    return () => window.removeEventListener("growlink:consent-saved", onSaved);
  }, []);

  useEffect(() => {
    if (!email) return;
    let live = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const ok = await hasCurrentStudentConsent(data.user.id).catch(() => true);
      if (live) setConsentOk((prev) => (prev === true ? true : ok));
    });
    return () => { live = false; };
  }, [email, pathname]);

  useEffect(() => {
    let mounted = true;
    const load = async (uid: string | undefined) => {
      if (!uid) return { roles: [] as AppRole[], type: null as string | null, contractor: false };
      // Student records uploaded by a university or residence are never
      // auto-claimed by student number / ID — a Grow-Link admin links them.
      const [nextRoles, profile, cid] = await Promise.all([
        fetchMyRoles(),
        supabase.from("student_profiles").select("student_type").eq("user_id", uid).maybeSingle(),
        supabase.rpc("current_contractor_id"),
      ]);
      return { roles: nextRoles, type: (profile.data?.student_type ?? null) as string | null, contractor: !!cid.data };
    };
    (async () => {
      const { data } = await supabase.auth.getUser();
      const next = await load(data.user?.id);
      if (!mounted) return;
      setEmail(data.user?.email ?? null);
      setRoles(next.roles);
      setStudentType(next.type);
      setIsContractor(next.contractor);
      setChecking(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setEmail(s?.user?.email ?? null);
      if (s?.user) void load(s.user.id).then((n) => { setRoles(n.roles); setStudentType(n.type); setIsContractor(n.contractor); });
      else { setRoles([]); setStudentType(null); setIsContractor(false); }
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    router.invalidate();
  };

  if (checking) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  if (!email) return <PortalSignIn returnTo={pathname} />;

  // Contractors (service providers) belong in the Contractor Portal.
  const isAdmin = roles.some((r) => r === "super_admin" || r === "grow_link_admin" || r === "manager");
  if (isContractor && !isAdmin) {
    return (
      <Denied
        title="Contractor Portal"
        body="You're signed in as a contractor. Your bookings, quotes and invoices are in your Contractor Portal."
        homeLabel="Go to my Contractor Portal"
        onHome={() => navigate({ to: "/providers/portal" })}
        onSignOut={signOut}
      />
    );
  }

  // Strict role gate: only students (and super admins) may use the student portal.
  const allowed = roles.length === 0 || roles.some((r) => PORTAL_ROLES.includes(r));
  if (!allowed) {
    void logAccessDenied({ action: "view", module: "dashboard", path: "/portal", roles });
    const home = landingPathForRoles(roles);
    return (
      <Denied
        title="Student portal only"
        body="Your account isn't a student account, so this portal is not available to you. This attempt has been logged."
        onHome={() => navigate({ to: home })}
        onSignOut={signOut}
      />
    );
  }


  const persona = resolvePersona(roles, studentType);
  // Landlords, funders, employers, university staff: send them to their own console.
  if (["provider", "funder", "employer", "university"].includes(persona)) {
    const home = landingPathForRoles(roles);
    if (home !== "/portal") {
      void navigate({ to: home, replace: true });
      return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
    }
  }
  // POPIA: students confirm consent for the current policy version before using the portal.
  const isStudentPersona = !isAdmin && (roles.length === 0 || roles.includes("student" as AppRole));
  if (isStudentPersona && consentOk === false && !/^\/portal\/(consent|privacy)/.test(pathname)) {
    void navigate({ to: "/portal/consent", replace: true });
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  const nav = PORTAL_NAV.filter((item) => canOpenPortalArea(persona, item.area));

  // Section gate: a graduate account, for example, may only open Nexus.
  const seg = pathname.replace(/^\/portal\/?/, "").split("/")[0] ?? "";
  const area = PATH_TO_AREA[seg];
  const sectionBlocked = area !== undefined && !canOpenPortalArea(persona, area);
  if (sectionBlocked) {
    void logAccessDenied({ action: "view", module: "dashboard", path: pathname, roles });
  }

  return (
    <div className="gl-app-shell min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-border/70 bg-white/75 backdrop-blur-xl">

        <div className="mx-auto w-full max-w-5xl px-4 py-2 sm:py-3">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
            <img src={BRAND_LOGO_URL} alt="Grow-Link" className="h-9 w-9 shrink-0 object-contain sm:h-11 sm:w-11" />
            <div className="min-w-0">
              <div className="truncate font-serif text-base font-semibold leading-tight sm:text-lg md:text-xl">
                {persona === "graduate" ? "Graduate Portal" : "Student Portal"}
              </div>
              <span className="hidden truncate text-xs text-muted-foreground lg:block">{email}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground sm:gap-2">
              <Button variant="ghost" size="sm" asChild>
                <Link to="/security" aria-label="Security">
                  <ShieldAlert className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Security</span>
                </Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={signOut} aria-label="Sign out">
                <LogOut className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          </div>

          <nav
            aria-label="Portal sections"
            className="-mx-1 mt-1 flex items-center gap-1 overflow-x-auto px-1 pb-1 text-sm sm:gap-3"
          >
            {nav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="flex min-h-11 items-center whitespace-nowrap rounded-md px-2 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-9"
                activeProps={{ className: "text-foreground font-medium", "aria-current": "page" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>

        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="max-w-5xl mx-auto p-4 sm:p-6 outline-none">
        {pathname !== "/portal" && <BackButton fallbackTo="/portal" className="mb-3" />}
        {sectionBlocked ? (
          <Denied
            inline
            title="Not available on your account"
            body={`This section isn't part of the ${PERSONA_LABELS[persona].toLowerCase()} portal. This attempt has been logged.`}
            onHome={() => navigate({ to: nav[0]?.to ?? "/portal" })}
            onSignOut={signOut}
          />
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}

function Denied({
  title, body, onHome, onSignOut, inline, homeLabel = "Go to my dashboard",
}: {
  title: string;
  body: string;
  onHome: () => void;
  onSignOut: () => void;
  inline?: boolean;
  homeLabel?: string;
}) {
  const card = (
    <Card className="w-full max-w-md p-8 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <h2 className="mt-4 font-serif text-xl font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={onHome}>{homeLabel}</Button>
        <Button variant="outline" onClick={onSignOut}>Sign out</Button>
      </div>
    </Card>
  );
  if (inline) return <div className="flex justify-center py-10">{card}</div>;
  return <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">{card}</div>;
}


const LAST_MAGIC_EMAIL_KEY = "gl.portal.magicEmail";

/** Friendly copy for the error GoTrue appends to the URL when a link fails. */
function magicLinkErrorMessage(code: string | null, description: string | null) {
  if (code === "otp_expired") return "That sign-in link has expired. Links are valid for a short time and can only be used once.";
  if (code === "access_denied") return "That sign-in link is no longer valid — it may have already been used.";
  if (description) return description.replace(/\+/g, " ");
  return "That sign-in link didn't work. It may have expired or already been used.";
}

function PortalSignIn({ returnTo }: { returnTo?: string }) {
  const [mode, setMode] = useState<"magic" | "password">("magic");
  const [busy, setBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [lastEmail, setLastEmail] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const target = returnTo && returnTo.startsWith("/portal") ? returnTo : "/portal/reports";
  const applying = target.includes("/housing/apply");

  // Funnel: the visitor wanted the application form but hit the sign-in wall.
  useEffect(() => {
    if (applying) trackApplySignInRequired();
  }, [applying]);

  // Expired / invalid magic links come back as error params in the hash or query.
  useEffect(() => {
    try {
      setLastEmail(localStorage.getItem(LAST_MAGIC_EMAIL_KEY));
    } catch {
      /* storage unavailable */
    }
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    const err = hash.get("error") ?? query.get("error");
    const code = hash.get("error_code") ?? query.get("error_code");
    const description = hash.get("error_description") ?? query.get("error_description");
    if (!err && !code) return;
    setLinkError(magicLinkErrorMessage(code, description));
    // Clear the error out of the URL so a refresh doesn't re-show it.
    window.history.replaceState({}, "", window.location.pathname + window.location.search.replace(/[?&](error|error_code|error_description)=[^&]*/g, "").replace(/^&/, "?"));
  }, []);

  const sendMagicLink = async (email: string) => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}${target}` },
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return false;
    }
    try {
      localStorage.setItem(LAST_MAGIC_EMAIL_KEY, email);
    } catch {
      /* storage unavailable */
    }
    setLastEmail(email);
    toast.success("Check your email for a sign-in link.");
    return true;
  };

  const handleMagic = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const ok = await sendMagicLink(String(fd.get("email")));
    if (ok) {
      setLinkError(null);
      setResent(true);
    }
  };

  const handleResend = async () => {
    if (!lastEmail) return;
    const ok = await sendMagicLink(lastEmail);
    if (ok) {
      setLinkError(null);
      setResent(true);
    }
  };





  const handlePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await signInWithPasswordUnblocked(
      String(fd.get("email")),
      String(fd.get("password")),
    );
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Signed in");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-2"><GraduationCap className="h-8 w-8 text-primary" /></div>
          <CardTitle>{applying ? "Sign in to apply" : "Student portal"}</CardTitle>
          <CardDescription>
            {applying
              ? "Your accommodation application is saved to your student account — sign in or create one to open the form."
              : "Sign in with the email address on file to access your room verification reports."}
          </CardDescription>

        </CardHeader>
        <CardContent className="space-y-4">
          {linkError ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <div className="space-y-2">
                  <p className="font-medium text-destructive">Sign-in link expired or invalid</p>
                  <p className="text-muted-foreground">
                    {linkError} {applying ? "Send yourself a fresh link to continue your application." : "Send yourself a fresh link to continue."}
                  </p>
                  {lastEmail ? (
                    <Button size="sm" onClick={handleResend} disabled={busy}>
                      {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null} Resend link to {lastEmail}
                    </Button>
                  ) : (
                    <p className="text-muted-foreground">Enter your email below and we&apos;ll send a new link.</p>
                  )}
                </div>
              </div>
            </div>
          ) : null}
          {resent && !linkError ? (
            <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground" role="status">
              A new sign-in link is on its way{lastEmail ? ` to ${lastEmail}` : ""}. Open it on this device to continue.
            </p>
          ) : null}
          <div className="flex gap-1 rounded-md bg-muted p-1 text-sm">
            <button type="button" onClick={() => setMode("magic")} className={`flex-1 rounded px-2 py-1 ${mode === "magic" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Email link</button>
            <button type="button" onClick={() => setMode("password")} className={`flex-1 rounded px-2 py-1 ${mode === "password" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Password</button>
          </div>
          {mode === "magic" ? (

            <form onSubmit={handleMagic} className="space-y-3">
              <div>
                <Label htmlFor="me">Email</Label>
                <Input id="me" name="email" type="email" required defaultValue={lastEmail ?? ""} placeholder="you@example.com" />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null} Send sign-in link
              </Button>
              <p className="text-xs text-muted-foreground text-center">We&apos;ll email you a secure link — no password needed.</p>
            </form>
          ) : (
            <form onSubmit={handlePassword} className="space-y-3">
              <div>
                <Label htmlFor="pe">Email</Label>
                <Input id="pe" name="email" type="email" required />
              </div>
              <div>
                <Label htmlFor="pp">Password</Label>
                <Input id="pp" name="password" type="password" required />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null} Sign in
              </Button>
            </form>
          )}
          <p className="text-center text-sm text-muted-foreground">
            New to Grow-Link? <Link to="/auth" search={{ mode: "signup" as const }} className="text-primary underline underline-offset-2">Create a student account</Link>
          </p>
        </CardContent>

      </Card>
    </div>
  );
}
