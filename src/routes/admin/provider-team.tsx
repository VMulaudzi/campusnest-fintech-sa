import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Mail, ShieldCheck, UserPlus, Users, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ACCESS_LEVELS,
  ACCESS_LEVEL_HINTS,
  ACCESS_LEVEL_LABELS,
  suggestTempPassword,
  useMyProviderAccess,
  useMyProviderTeam,
  type ProviderAccessLevel,
} from "@/lib/provider-team";
import { createProviderTeamMember, inviteProviderTeamMember } from "@/lib/provider-team.functions";

export const Route = createFileRoute("/admin/provider-team")({
  head: () => ({
    meta: [
      { title: "Residence team & access — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Invite or create logins for your residence team and choose exactly how much of your portfolio each person may see and change.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="provider_team">
      <Page />
    </RequireModule>
  ),
});

function LevelSelect({
  value,
  onChange,
  id,
}: {
  value: ProviderAccessLevel;
  onChange: (v: ProviderAccessLevel) => void;
  id?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as ProviderAccessLevel)}>
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ACCESS_LEVELS.map((l) => (
          <SelectItem key={l} value={l}>
            {ACCESS_LEVEL_LABELS[l]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Page() {
  const qc = useQueryClient();
  const teamQ = useMyProviderTeam();
  const accessQ = useMyProviderAccess();
  const invite = useServerFn(inviteProviderTeamMember);
  const createLogin = useServerFn(createProviderTeamMember);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [level, setLevel] = useState<ProviderAccessLevel>("operations");
  const [note, setNote] = useState("");
  const [password, setPassword] = useState(suggestTempPassword());

  const isSubAccount = accessQ.data?.isTeamMember === true;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["provider-team"] });
  };

  const inviteM = useMutation({
    mutationFn: () =>
      invite({
        data: { email, fullName: fullName || null, accessLevel: level, note: note || null },
      }),
    onSuccess: (r) => {
      toast.success(
        r.linkedExistingAccount
          ? "Existing account added to your team"
          : r.emailed
            ? "Invitation emailed"
            : "Invitation created — share the link with them",
      );
      setEmail("");
      setFullName("");
      setNote("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createM = useMutation({
    mutationFn: () =>
      createLogin({ data: { email, fullName: fullName || null, accessLevel: level, password } }),
    onSuccess: () => {
      toast.success("Login created — share the temporary password");
      setEmail("");
      setFullName("");
      setPassword(suggestTempPassword());
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateLevel = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: ProviderAccessLevel }) => {
      const { error } = await supabase
        .from("provider_team_members")
        .update({ access_level: next })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Access level updated");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("provider_team_members")
        .update({ status: "revoked" })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Access revoked");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const busy = inviteM.isPending || createM.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Residence team & access"
        description="Add the people who work on your residences and decide exactly what each of them may do."
      />

      {isSubAccount ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">You are part of a residence team</CardTitle>
            <CardDescription>
              Your access level is{" "}
              <strong>{ACCESS_LEVEL_LABELS[accessQ.data?.level ?? "view"]}</strong>. Only the main
              provider account can add or change team members.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4" /> Add someone to your team
            </CardTitle>
            <CardDescription>
              Invite them by email, or create the login yourself with a temporary password if they
              have no reliable inbox. Either way they only ever see your residences.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="team-email" className="text-xs">
                Email address
              </Label>
              <Input
                id="team-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.co.za"
              />
            </div>
            <div>
              <Label htmlFor="team-name" className="text-xs">
                Full name
              </Label>
              <Input
                id="team-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Optional"
                maxLength={120}
              />
            </div>
            <div>
              <Label htmlFor="team-level" className="text-xs">
                Access level
              </Label>
              <LevelSelect id="team-level" value={level} onChange={setLevel} />
              <p className="mt-1 text-xs text-muted-foreground">{ACCESS_LEVEL_HINTS[level]}</p>
            </div>
            <div>
              <Label htmlFor="team-password" className="text-xs">
                Temporary password (direct create only)
              </Label>
              <div className="flex gap-2">
                <Input
                  id="team-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPassword(suggestTempPassword())}
                >
                  New
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                They must choose their own password at first sign-in.
              </p>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="team-note" className="text-xs">
                Note in the invitation email
              </Label>
              <Textarea
                id="team-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Optional message"
              />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button disabled={busy || !email} onClick={() => inviteM.mutate()}>
                {inviteM.isPending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="mr-1 h-4 w-4" />
                )}
                Send invitation
              </Button>
              <Button
                variant="outline"
                disabled={busy || !email || password.length < 8}
                onClick={() => createM.mutate()}
              >
                {createM.isPending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="mr-1 h-4 w-4" />
                )}
                Create login with password
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4" /> Your team
          </CardTitle>
          <CardDescription>
            Change someone's level or revoke their access at any time.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {teamQ.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (teamQ.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No team members yet.</p>
          ) : (
            (teamQ.data ?? []).map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.full_name || m.email}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                </div>
                <Badge
                  variant={
                    m.status === "active"
                      ? "default"
                      : m.status === "invited"
                        ? "secondary"
                        : "outline"
                  }
                >
                  {m.status === "active"
                    ? "Active"
                    : m.status === "invited"
                      ? "Invited"
                      : "Revoked"}
                </Badge>
                {m.status !== "revoked" && !isSubAccount ? (
                  <>
                    <div className="w-44">
                      <LevelSelect
                        value={m.access_level}
                        onChange={(next) => updateLevel.mutate({ id: m.id, next })}
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => revoke.mutate(m.id)}
                      aria-label={`Revoke access for ${m.email}`}
                    >
                      <XCircle className="mr-1 h-4 w-4" /> Revoke
                    </Button>
                  </>
                ) : (
                  <Badge variant="outline">{ACCESS_LEVEL_LABELS[m.access_level]}</Badge>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
