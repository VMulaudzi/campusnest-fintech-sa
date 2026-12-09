import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, Plus, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import uAlertLogo from "@/assets/u-alert-logo.webp.asset.json";
import { createSecurityCompanyLogin } from "@/lib/security-company-accounts.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/admin/security-companies")({
  head: () => ({
    meta: [
      { title: "Security companies — U-Alert — Grow-Link" },
      {
        name: "description",
        content:
          "Register the security companies residences use for U-Alert and give their control rooms a login.",
      },
      { property: "og:title", content: "Security companies — U-Alert — Grow-Link" },
      {
        property: "og:description",
        content:
          "Register the security companies residences use for U-Alert and give their control rooms a login.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityCompaniesPage,
});

const db = supabase as any;

type Company = {
  id: string;
  name: string;
  psira_number: string | null;
  control_room_phone: string | null;
  email: string | null;
  status: string;
  security_company_members: { id: string; full_name: string | null; email: string | null }[];
};

function SecurityCompaniesPage() {
  const qc = useQueryClient();
  const companies = useQuery({
    queryKey: ["security-companies-admin"],
    queryFn: async () => {
      const { data, error } = await db
        .from("security_companies")
        .select(
          "id, name, psira_number, control_room_phone, email, status, security_company_members(id, full_name, email)",
        )
        .order("name");
      if (error) throw error;
      return (data ?? []) as Company[];
    },
  });
  const usage = useQuery({
    queryKey: ["security-company-usage"],
    queryFn: async () => {
      const { data } = await db
        .from("accommodations")
        .select("security_company_id")
        .not("security_company_id", "is", null);
      const m: Record<string, number> = {};
      for (const r of (data ?? []) as { security_company_id: string }[])
        m[r.security_company_id] = (m[r.security_company_id] ?? 0) + 1;
      return m;
    },
  });
  const [form, setForm] = useState({
    name: "",
    psira_number: "",
    control_room_phone: "",
    email: "",
  });
  const add = async () => {
    const { error } = await db.from("security_companies").insert({
      name: form.name.trim(),
      psira_number: form.psira_number.trim() || null,
      control_room_phone: form.control_room_phone.trim() || null,
      email: form.email.trim() || null,
    });
    if (error) return toast.error(error.message);
    toast.success("Security company added — now give its control room a login");
    setForm({ name: "", psira_number: "", control_room_phone: "", email: "" });
    void qc.invalidateQueries({ queryKey: ["security-companies-admin"] });
  };
  const setStatus = async (c: Company, status: "active" | "suspended") => {
    const { error } = await db.from("security_companies").update({ status }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success(
      status === "active"
        ? "Company reactivated"
        : "Company suspended — it no longer receives alerts",
    );
    void qc.invalidateQueries({ queryKey: ["security-companies-admin"] });
  };

  return (
    <div className="space-y-4">
      <div>
        <img src={uAlertLogo.url} alt="U-Alert" className="mb-2 h-9 w-auto" />
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold">
          <ShieldCheck className="h-6 w-6 text-primary" /> Security companies
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Each residence chooses one of these companies on its Emergency alerts page. When a student
          presses the emergency button, the company's control-room logins get the alert with the
          residence, room and location (never the student's name), accept it, and the student sees
          who is coming and when.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a security company</CardTitle>
          <CardDescription>Check the PSIRA registration before adding a company.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Company name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Vhembe Guarding"
            />
          </div>
          <div>
            <Label>PSIRA number</Label>
            <Input
              value={form.psira_number}
              onChange={(e) => setForm({ ...form, psira_number: e.target.value })}
            />
          </div>
          <div>
            <Label>Control-room phone</Label>
            <Input
              inputMode="tel"
              value={form.control_room_phone}
              onChange={(e) => setForm({ ...form, control_room_phone: e.target.value })}
              placeholder="Students can call this"
            />
          </div>
          <div>
            <Label>Email</Label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Button disabled={form.name.trim().length < 2} onClick={add}>
              <Plus className="mr-1 h-4 w-4" /> Add company
            </Button>
          </div>
        </CardContent>
      </Card>

      {companies.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {!companies.isLoading && !(companies.data ?? []).length && (
        <p className="text-sm text-muted-foreground">No security companies yet.</p>
      )}
      {(companies.data ?? []).map((c) => (
        <CompanyCard key={c.id} c={c} residences={usage.data?.[c.id] ?? 0} onStatus={setStatus} />
      ))}
    </div>
  );
}

function CompanyCard({
  c,
  residences,
  onStatus,
}: {
  c: Company;
  residences: number;
  onStatus: (c: Company, s: "active" | "suspended") => void;
}) {
  const qc = useQueryClient();
  const createLogin = useServerFn(createSecurityCompanyLogin);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const addLogin = async () => {
    setBusy(true);
    try {
      const r = await createLogin({ data: { companyId: c.id, fullName, email } });
      setFullName("");
      setEmail("");
      if (r.link) {
        setLink(r.link);
        toast.success("Login created — copy the sign-in link and send it to them");
      } else toast.success("Login created — we emailed them a sign-in link");
      void qc.invalidateQueries({ queryKey: ["security-companies-admin"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the login");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    const { error } = await db.from("security_company_members").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Login removed from this company");
    void qc.invalidateQueries({ queryKey: ["security-companies-admin"] });
  };
  const members = c.security_company_members ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {c.name}
          <Badge variant={c.status === "active" ? "default" : "secondary"}>
            {c.status === "active" ? "Active" : "Suspended"}
          </Badge>
          <span className="text-xs font-normal text-muted-foreground">
            {residences} residence{residences === 1 ? "" : "s"}
          </span>
        </CardTitle>
        <CardDescription>
          {[
            c.psira_number && `PSIRA ${c.psira_number}`,
            c.control_room_phone && `Control room ${c.control_room_phone}`,
            c.email,
          ]
            .filter(Boolean)
            .join(" · ") || "No contact details"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {members.length === 0 ? (
          <p className="rounded-md border border-destructive/40 p-2 text-destructive">
            No control-room login yet — this company cannot receive alerts until you add one.
          </p>
        ) : (
          <ul className="space-y-1">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-md border p-2"
              >
                <span>
                  {m.full_name ?? "Control room"} · {m.email}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => remove(m.id)}
                  aria-label="Remove login"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {c.status === "active" && (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label>Name</Label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Control room operator"
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button
              disabled={busy || fullName.trim().length < 2 || !email.includes("@")}
              onClick={addLogin}
            >
              <UserPlus className="mr-1 h-4 w-4" /> Add login
            </Button>
          </div>
        )}
        {link && (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted p-2 text-xs">
            <span className="break-all">{link}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(link);
                toast.success("Link copied");
              }}
            >
              <Copy className="mr-1 h-3 w-3" /> Copy
            </Button>
          </div>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => onStatus(c, c.status === "active" ? "suspended" : "active")}
        >
          {c.status === "active" ? "Suspend company" : "Reactivate company"}
        </Button>
      </CardContent>
    </Card>
  );
}
