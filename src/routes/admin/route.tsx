import { createFileRoute, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AdminSidebar } from "@/components/admin-sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { RequireModule } from "@/components/require-module";
import { NotificationsBell } from "@/components/notifications-bell";
import { BackButton } from "@/components/back-button";
import { ADMIN_ROLES, PATH_TO_MODULE, fetchMyRoles, logAccessDenied, useCan, landingPathForRoles } from "@/lib/rbac";
import { partnerIsVerified } from "@/lib/partner-verification";
import { MFA_ENFORCED, hasVerifiedFactor, needsChallenge } from "@/lib/mfa";
import { BRAND_LOGO_URL } from "@/lib/brand";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });

    // Temporary bulk-provisioned password must be replaced before anything else.
    if (data.user.user_metadata?.must_change_password === true) throw redirect({ to: "/change-password" });

    // Strict role gate: only console roles may enter /admin at all.
    const roles = await fetchMyRoles();
    if (!roles.some((r) => ADMIN_ROLES.includes(r))) {
      void logAccessDenied({ action: "view", module: "dashboard", path: location.pathname, roles });
      throw redirect({ to: "/portal" });
    }

    // Second factor is disabled while the app is in development (MFA_ENFORCED).
    if (MFA_ENFORCED) {
      if (await needsChallenge()) throw redirect({ to: "/auth", search: { mode: "signin" } });
      if (!(await hasVerifiedFactor())) throw redirect({ to: "/security" });
    }


    // Eligibility gate: providers and funders stay locked out until approved.
    if (!(await partnerIsVerified(data.user.id))) {
      throw redirect({ to: "/verification" });
    }

    return { user: data.user, roles };
  },
  component: AuthedLayout,
});

// Path → module mapping lives in rbac.ts so route gates and write gates agree.



function AuthedLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const seg = pathname.replace(/^\/admin\/?/, "").split("/")[0] ?? "";
  const module = PATH_TO_MODULE[seg];
  const { roles } = useCan();
  const home = landingPathForRoles(roles);

  return (
    <SidebarProvider>
      <div className="gl-app-shell flex min-h-screen w-full bg-background">
        <AdminSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 min-w-0 items-center gap-3 border-b border-border/70 bg-white/75 px-4 backdrop-blur-xl sm:h-16 md:h-20">
            <SidebarTrigger className="shrink-0" />
            <img src={BRAND_LOGO_URL} alt="Grow-Link" className="h-9 w-9 shrink-0 object-contain sm:h-10 sm:w-10" />
            <span className="truncate font-serif text-base font-semibold">
              {roles.some((r) => ["super_admin", "campus_admin", "manager", "finance_officer"].includes(r))
                ? "Admin"
                : roles.includes("university_staff")
                  ? "University Portal"
                  : roles.includes("alumni_officer")
                    ? "Graduate & Alumni Office"
                  : roles.includes("accommodation_provider")
                    ? "Accommodation Portal"
                    : roles.includes("funder")
                      ? "Funder Portal"
                      : roles.includes("employer")
                        ? "Employer Portal"
                        : "Admin"}
            </span>
            <div className="ml-auto"><NotificationsBell /></div>
          </header>
          <main id="main-content" tabIndex={-1} className="flex-1 overflow-x-hidden p-4 sm:p-6 outline-none">
            {pathname !== home && (
              <BackButton fallbackTo={home} className="mb-3" />
            )}
            {module ? <RequireModule module={module}><Outlet /></RequireModule> : <Outlet />}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
