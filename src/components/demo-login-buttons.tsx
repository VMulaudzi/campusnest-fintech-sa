import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Building2, GraduationCap, House, WalletCards } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { createDemoLogin, DEMO_LOGIN_ACCOUNTS, type DemoLoginAccount } from "@/lib/demo-login.functions";
import { resolvePostAuthPath } from "@/lib/rbac";

const DEMO_ICONS = {
  housing: Building2,
  finance: WalletCards,
  landlord: House,
  student: GraduationCap,
} as const;

export function DemoLoginButtons() {
  const navigate = useNavigate();
  const requestDemoLogin = useServerFn(createDemoLogin);
  const [selected, setSelected] = useState<DemoLoginAccount | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openDemo = async (account: DemoLoginAccount) => {
    setSelected(account);
    setError(null);
    try {
      const credentials = await requestDemoLogin({ data: { account } });
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: credentials.email,
        token: credentials.token,
        type: "magiclink",
      });
      if (verifyError) throw new Error("The demo could not be opened. Please try again.");
      navigate({ to: await resolvePostAuthPath() });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The demo could not be opened. Please try again.";
      setError(message);
      toast.error(message);
      setSelected(null);
    }
  };

  return (
    <section aria-labelledby="demo-login-heading" className="border-t border-border pt-4">
      <div className="mb-3 text-center">
        <h2 id="demo-login-heading" className="text-sm font-semibold">Explore the UVU demo</h2>
        <p className="mt-1 text-xs text-muted-foreground">One tap opens a fictional demonstration account.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(DEMO_LOGIN_ACCOUNTS) as DemoLoginAccount[]).map((key) => {
          const Icon = DEMO_ICONS[key];
          const busy = selected === key;
          return (
            <Button
              key={key}
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal px-2 py-2 text-xs sm:text-sm"
              disabled={selected !== null}
              onClick={() => void openDemo(key)}
            >
              <Icon className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {busy ? "Opening…" : DEMO_LOGIN_ACCOUNTS[key].label}
            </Button>
          );
        })}
      </div>
      <p role="alert" aria-live="polite" className={error ? "mt-2 text-center text-sm text-destructive" : "sr-only"}>
        {error ?? ""}
      </p>
    </section>
  );
}
