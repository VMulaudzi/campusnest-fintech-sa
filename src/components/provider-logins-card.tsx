import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createProviderLogins, type ProviderLoginResult } from "@/lib/provider-logins.functions";

type ProviderRow = {
  id: string;
  name: string;
  email: string | null;
  account_user_id: string | null;
};

/**
 * Admin-only tool: give chosen service providers a sign-in built from the email
 * on their record. Nothing runs until specific contractors are ticked, so an
 * existing contractor's password is never reset by accident.
 */
export function ProviderLoginsCard() {
  const [results, setResults] = useState<ProviderLoginResult[]>([]);
  const [password, setPassword] = useState("Fulo1234!");
  const [selected, setSelected] = useState<string[]>([]);

  const providers = useQuery({
    queryKey: ["provider-login-candidates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_providers")
        .select("id, name, email, account_user_id")
        .order("name");
      if (error) throw new Error(error.message);
      return (data ?? []) as ProviderRow[];
    },
  });

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));

  const run = useMutation({
    mutationFn: async () =>
      await createProviderLogins({ data: { password, providerIds: selected } }),
    onSuccess: (res) => {
      setResults(res.results);
      const ok = res.results.filter((r) => r.status !== "skipped").length;
      toast.success(`${ok} login${ok === 1 ? "" : "s"} ready`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = providers.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-primary" /> Set up provider sign-ins
        </CardTitle>
        <CardDescription>
          Tick the contractors you want to set up, then run it. Only the ones you tick are affected
          — everyone else keeps their current password and settings. Contractors with no email saved
          are skipped; add their email first. Ask them to change the password after their first
          sign-in. Very common passwords are refused, so keep at least one symbol or number twist.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="provider-password">Starting password</Label>
          <Input
            id="provider-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="off"
          />
        </div>

        <div className="space-y-2">
          <Label>Contractors</Label>
          {providers.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading contractors…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No contractors on file yet.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {rows.map((p) => (
                <li key={p.id} className="flex items-center gap-3 p-3">
                  <Checkbox
                    id={`prov-${p.id}`}
                    checked={selected.includes(p.id)}
                    disabled={!p.email}
                    onCheckedChange={() => toggle(p.id)}
                  />
                  <Label
                    htmlFor={`prov-${p.id}`}
                    className="min-w-0 flex-1 cursor-pointer font-normal"
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.email ?? "No email saved — add one first"}
                    </span>
                  </Label>
                  {p.account_user_id ? <Badge variant="outline">Has a sign-in</Badge> : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button
          disabled={run.isPending || password.length < 8 || selected.length === 0}
          onClick={() => run.mutate()}
        >
          {run.isPending
            ? "Setting up…"
            : `Create or reset ${selected.length || "selected"} provider sign-in${selected.length === 1 ? "" : "s"}`}
        </Button>

        {results.length > 0 ? (
          <ul className="divide-y divide-border rounded-md border border-border">
            {results.map((r) => (
              <li
                key={r.providerId}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <Badge variant={r.status === "skipped" ? "outline" : "default"}>
                      {r.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[r.email, r.message].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
