import { createFileRoute, redirect, Outlet } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { resolveLandingPath } from "@/lib/rbac";
import { BackButton } from "@/components/back-button";

export const Route = createFileRoute("/onboarding")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    if (data.user.user_metadata?.must_change_password === true) throw redirect({ to: "/change-password" });
    const { data: profile } = await supabase
      .from("profiles")
      .select("onboarded_at")
      .eq("id", data.user.id)
      .maybeSingle();
    // Already through the wizard — go straight to wherever the role belongs.
    if (profile?.onboarded_at) throw redirect({ to: await resolveLandingPath() });
    return { user: data.user };
  },
  head: () => ({
    meta: [
      { title: "Set up your account — Grow-Link" },
      {
        name: "description",
        content: "Tell us your institution, campus and goals so Grow-Link opens the right dashboard for you.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OnboardingLayout,
});

function OnboardingLayout() {
  return (
    <div>
      <div className="mx-auto w-full max-w-3xl px-4 pt-4">
        <BackButton fallbackTo="/start" />
      </div>
      <Outlet />
    </div>
  );
}
