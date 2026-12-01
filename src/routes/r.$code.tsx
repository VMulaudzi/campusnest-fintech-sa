import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { storeReferralCode } from "@/lib/referral";
import { supabase } from "@/integrations/supabase/client";

type Search = { to?: string };

export const Route = createFileRoute("/r/$code")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    to: typeof search["to"] === "string" ? search["to"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Join Grow-Link — invitation link" },
      {
        name: "description",
        content:
          "You've been invited to Grow-Link. List your student residence and let Grow-Link handle accreditation, intake, invoicing and maintenance.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReferralLanding,
});

function ReferralLanding() {
  const { code } = Route.useParams();
  const { to } = Route.useSearch();

  useEffect(() => {
    storeReferralCode(code);
    // Only ever redirect within this site.
    const target = to && /^\/(?![\/\\])[^\\]*$/.test(to) ? to : "/living/list-your-property";
    // Log the click for the reseller's analytics; never block the redirect on it.
    void supabase
      .rpc("record_referral_click", { _code: code, _target: target })
      .then(() => undefined, () => undefined)
      .then(() => window.location.replace(target));
  }, [code, to]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
      <h1 className="mt-4 font-serif text-2xl font-semibold text-primary">Welcome to Grow-Link</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Taking you to the right page. Your invitation reference{" "}
        <span className="font-mono font-medium text-foreground">{code}</span> has been saved.
      </p>
    </div>
  );
}
