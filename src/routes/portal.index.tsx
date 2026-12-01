import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/portal/")({
  ssr: false,
  beforeLoad: async () => {
    // Public / graduate students go straight to Nexus; resident students land on housing.
    let type = "resident";
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (uid) {
        const { data } = await supabase
          .from("student_profiles")
          .select("student_type")
          .eq("user_id", uid)
          .maybeSingle();
        if (data?.student_type) type = data.student_type;
      }
    } catch {
      // fall through to the default
    }
    throw redirect({ to: type === "resident" ? "/portal/home" : "/portal/nexus" });
  },
});
