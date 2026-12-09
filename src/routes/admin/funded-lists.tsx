import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMyBuildings } from "@/lib/my-buildings";

export const Route = createFileRoute("/admin/funded-lists")({
  head: () => ({
    meta: [{ title: "Funded list check — Grow-Link" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

const db = supabase;
const THIS_YEAR = new Date().getFullYear();
const YEARS = [THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1];

/** Minimal CSV parser (handles quoted fields). Returns rows of lower-cased header → value. */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, ""),
  );
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
const pick = (r: Record<string, string>, keys: string[]) => {
  for (const k of keys) if (r[k]) return r[k];
  return "";
};
const SN_KEYS = [
  "student_number",
  "student_no",
  "studentnumber",
  "student_num",
  "student_id",
  "sn",
];
const NAME_KEYS = ["full_name", "name", "student_name", "names"];

function Page() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Funded list check"
        description="Universities and funders upload their bursary holders. Residences upload applicants (or pull in housing applications) and see who is funded, matched by student number, then accept or reject unfunded students."
      />
      <Tabs defaultValue="check">
        <TabsList>
          <TabsTrigger value="check">Applicant check (residences)</TabsTrigger>
          <TabsTrigger value="list">Funded list (universities & funders)</TabsTrigger>
        </TabsList>
        <TabsContent value="check">
          <ApplicantCheck />
        </TabsContent>
        <TabsContent value="list">
          <FundedListUpload />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------------- Funded list upload ---------------- */
function FundedListUpload() {
  const qc = useQueryClient();
  const [owner, setOwner] = useState<string>("");
  const [year, setYear] = useState(String(THIS_YEAR));
  const [busy, setBusy] = useState(false);

  const owners = useQuery({
    queryKey: ["funded-owners"],
    queryFn: async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);
      const uid = auth.user?.id;
      if (!uid) throw new Error("Sign in to view funded lists.");
      const [rolesResult, assignmentsResult, fundersResult] = await Promise.all([
        db.from("user_roles").select("role").eq("user_id", uid),
        db
          .from("staff_university_assignments")
          .select("university_id, university:universities(id, name)")
          .eq("user_id", uid),
        db.from("funders").select("id, name").order("name"),
      ]);
      if (rolesResult.error) throw new Error(rolesResult.error.message);
      if (assignmentsResult.error) throw new Error(assignmentsResult.error.message);
      if (fundersResult.error) throw new Error(fundersResult.error.message);
      const admin = (rolesResult.data ?? []).some((role) =>
        ["super_admin", "manager", "campus_admin"].includes(role.role),
      );
      let unis = (assignmentsResult.data ?? [])
        .map((assignment) => assignment.university)
        .filter(Boolean);
      if (admin) {
        const { data, error } = await db.from("universities").select("id, name").order("name");
        if (error) throw new Error(error.message);
        unis = data ?? [];
      }
      return [
        ...unis.map((u) => ({ key: `u:${u.id}`, label: `University · ${u.name}` })),
        ...(fundersResult.data ?? []).map((funder) => ({
          key: `f:${funder.id}`,
          label: `Funder · ${funder.name}`,
        })),
      ];
    },
  });

  const entries = useQuery({
    queryKey: ["funded-entries", owner, year],
    enabled: !!owner,
    queryFn: async () => {
      const [kind, id] = owner.split(":");
      const { data, error } = await db
        .from("funded_list_entries")
        .select("id, student_number, full_name, funding_categories, amount, created_at")
        .eq(kind === "u" ? "university_id" : "funder_id", id)
        .eq("academic_year", Number(year))
        .order("student_number")
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const upload = async (file: File) => {
    if (!owner) return toast.error("Choose the university or funder first");
    setBusy(true);
    try {
      const rows = parseCsv(await file.text());
      const [kind, id] = owner.split(":");
      const errors: string[] = [];
      const payload = rows
        .map((r, i) => {
          const sn = pick(r, SN_KEYS);
          if (!sn) errors.push(`Row ${i + 2}: no student number`);
          const cats = pick(r, [
            "funding_categories",
            "categories",
            "category",
            "funding_category",
            "covers",
          ]);
          const amt = pick(r, ["amount", "total", "funded_amount"]).replace(/[^0-9.]/g, "");
          return {
            university_id: kind === "u" ? id : null,
            funder_id: kind === "f" ? id : null,
            academic_year: Number(year),
            student_number: sn,
            full_name:
              pick(r, NAME_KEYS) ||
              [pick(r, ["first_name", "firstname"]), pick(r, ["last_name", "surname"])]
                .filter(Boolean)
                .join(" ") ||
              null,
            id_number: pick(r, ["id_number", "id_no", "sa_id", "id"]) || null,
            funding_categories: cats
              ? cats
                  .split(/[|;/]+/)
                  .map((c) => c.trim().toLowerCase().replace(/\s+/g, "_"))
                  .filter(Boolean)
              : [],
            amount: amt ? Number(amt) : null,
          };
        })
        .filter((p) => p.student_number);
      if (!payload.length)
        throw new Error(errors[0] ?? "No rows found — the file needs a student_number column");
      // replace this owner's list for the year so re-uploads stay clean
      const del = db.from("funded_list_entries").delete().eq("academic_year", Number(year));
      const { error: dErr } = await (kind === "u"
        ? del.eq("university_id", id)
        : del.eq("funder_id", id));
      if (dErr) throw dErr;
      const seen = new Set<string>();
      const unique = payload.filter((p) => {
        const k = p.student_number.toUpperCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      for (let i = 0; i < unique.length; i += 500) {
        const { error } = await db.from("funded_list_entries").insert(unique.slice(i, i + 500));
        if (error) throw error;
      }
      toast.success(
        `${unique.length} funded students saved${errors.length ? ` · ${errors.length} rows skipped (no student number)` : ""}`,
      );
      qc.invalidateQueries({ queryKey: ["funded-entries"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload a funded (bursary holder) list</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          CSV columns: <b>student_number</b> (required), full_name, id_number, funding_categories
          (e.g. <i>accommodation;tuition;books</i>), amount. Uploading again replaces the list for
          that year. Residences never see this list — only whether their own applicants are on it.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <Select value={owner} onValueChange={setOwner}>
            <SelectTrigger>
              <SelectValue placeholder="University or funder" />
            </SelectTrigger>
            <SelectContent>
              {(owners.data ?? []).map((o) => (
                <SelectItem key={o.key} value={o.key}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {YEARS.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="file"
            accept=".csv,text/csv"
            disabled={busy || !owner}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
        </div>
        {owner && (
          <div>
            <p className="mb-2 font-medium">
              {entries.data?.length ?? 0} funded students on file for {year}
            </p>
            <div className="max-h-96 overflow-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-2 text-left">Student no.</th>
                    <th className="p-2 text-left">Name</th>
                    <th className="p-2 text-left">Covers</th>
                    <th className="p-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(entries.data ?? []).map((entry) => (
                    <tr key={entry.id} className="border-t">
                      <td className="p-2">{entry.student_number}</td>
                      <td className="p-2">{entry.full_name ?? "—"}</td>
                      <td className="p-2">{(entry.funding_categories ?? []).join(", ") || "—"}</td>
                      <td className="p-2 text-right">
                        {entry.amount != null
                          ? `R${Number(entry.amount).toLocaleString("en-ZA")}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------------- Applicant check ---------------- */
function ApplicantCheck() {
  const qc = useQueryClient();
  const my = useMyBuildings();
  const [b, setB] = useState("");
  const [year, setYear] = useState(String(THIS_YEAR));
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "funded" | "unfunded">("all");

  const report = useQuery({
    queryKey: ["funded-match", b, year],
    enabled: !!b,
    queryFn: async () => {
      const { data, error } = await db.rpc("funded_match_for_building", {
        _accommodation_id: b,
        _year: Number(year),
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["funded-match"] });

  const uploadApplicants = async (file: File) => {
    setBusy(true);
    try {
      const rows = parseCsv(await file.text());
      const payload = rows
        .map((r) => ({
          accommodation_id: b,
          academic_year: Number(year),
          source: "upload",
          student_number: pick(r, SN_KEYS),
          full_name:
            pick(r, NAME_KEYS) ||
            [pick(r, ["first_name", "firstname"]), pick(r, ["last_name", "surname"])]
              .filter(Boolean)
              .join(" ") ||
            null,
          email: pick(r, ["email", "email_address"]) || null,
        }))
        .filter((p) => p.student_number);
      if (!payload.length)
        throw new Error("No rows found — the file needs a student_number column");
      // Student numbers come back masked while the data freeze is on, so let the
      // database's unique rule detect duplicates instead of comparing in the browser.
      const seen = new Set<string>();
      const fresh = payload.filter((p) => {
        const k = p.student_number.trim().toUpperCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      let added = 0;
      for (const row of fresh) {
        const { error } = await db.from("provider_applicant_reviews").insert(row);
        if (!error) added++;
        else if (error.code !== "23505") throw error;
      }
      toast.success(
        `${added} applicants added${payload.length - added ? ` · ${payload.length - added} already on the list` : ""}`,
      );
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const importApps = async () => {
    setBusy(true);
    const { data, error } = await db.rpc("import_building_applications", {
      _accommodation_id: b,
      _year: Number(year),
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`${data ?? 0} housing applicants added`);
    refresh();
  };

  const decide = async (id: string, decision: "accepted" | "rejected" | "pending") => {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await db
      .from("provider_applicant_reviews")
      .update({
        decision,
        decided_by: decision === "pending" ? null : auth.user?.id,
        decided_at: decision === "pending" ? null : new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  };

  const remove = async (id: string) => {
    const { error } = await db.from("provider_applicant_reviews").delete().eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  };

  const rows = report.data ?? [];
  const funded = rows.filter((r) => r.funded).length;
  const unfunded = rows.length - funded;
  const shown = rows.filter(
    (r) => filter === "all" || (filter === "funded" ? r.funded : !r.funded),
  );

  const exportCsv = () => {
    const lines = [
      ["student_number", "name", "source", "funded", "funded_by", "covers", "decision"].join(","),
    ];
    for (const r of rows)
      lines.push(
        [
          r.student_number,
          r.full_name ?? r.funded_name ?? "",
          r.source,
          r.funded ? "yes" : "no",
          r.funded_by ?? "",
          (r.funding_categories ?? []).join(";"),
          r.funded ? "funded" : r.decision,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(","),
      );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = `funded-report-${year}.csv`;
    a.click();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Compare applicants with funded lists</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          <Select value={b} onValueChange={setB}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a residence" />
            </SelectTrigger>
            <SelectContent>
              {(my.data?.buildings ?? []).map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {YEARS.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {b && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex">
                <span className="sr-only">Upload applicants CSV</span>
                <Input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={busy}
                  className="max-w-xs"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadApplicants(f);
                    e.target.value = "";
                  }}
                />
              </label>
              <Button variant="outline" size="sm" disabled={busy} onClick={importApps}>
                Add students who applied
              </Button>
              <Button variant="outline" size="sm" disabled={!rows.length} onClick={exportCsv}>
                Download report
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Applicant CSV columns: <b>student_number</b> (required), full_name, email.
            </p>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["all", "Applicants", rows.length],
                  ["funded", "Funded", funded],
                  ["unfunded", "Not funded", unfunded],
                ] as const
              ).map(([k, l, n]) => (
                <button
                  key={k}
                  onClick={() => setFilter(k)}
                  className={`rounded-md border p-2 text-left ${filter === k ? "border-primary bg-muted" : ""}`}
                >
                  <p className="text-xs text-muted-foreground">{l}</p>
                  <p className="text-lg font-semibold">{n}</p>
                </button>
              ))}
            </div>

            {report.error ? (
              <p className="text-destructive">{(report.error as Error).message}</p>
            ) : shown.length === 0 ? (
              <p className="text-muted-foreground">
                No applicants yet. Upload a list or add students who applied.
              </p>
            ) : (
              <div className="space-y-2">
                {shown.map((r) => (
                  <div
                    key={r.review_id}
                    className="flex flex-col gap-2 rounded-md border p-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {r.full_name || r.funded_name || "—"}{" "}
                        <span className="text-xs text-muted-foreground">
                          · {r.student_number} ·{" "}
                          {r.source === "application" ? "applied" : "uploaded"}
                        </span>
                      </p>
                      {r.funded ? (
                        <p className="text-xs text-success-ink">
                          Funded by {r.funded_by}
                          {r.funding_categories?.length
                            ? ` · covers ${r.funding_categories.join(", ").replace(/_/g, " ")}`
                            : ""}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Not on any funded list for {year}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {r.funded ? (
                        <Badge>Funded</Badge>
                      ) : (
                        <>
                          <Badge
                            variant={
                              r.decision === "accepted"
                                ? "default"
                                : r.decision === "rejected"
                                  ? "destructive"
                                  : "secondary"
                            }
                            className="capitalize"
                          >
                            {r.decision === "pending" ? "Awaiting decision" : r.decision}
                          </Badge>
                          {r.decision !== "accepted" && (
                            <Button size="sm" onClick={() => decide(r.review_id, "accepted")}>
                              Accept
                            </Button>
                          )}
                          {r.decision !== "rejected" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => decide(r.review_id, "rejected")}
                            >
                              Reject
                            </Button>
                          )}
                          {r.decision !== "pending" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => decide(r.review_id, "pending")}
                            >
                              Undo
                            </Button>
                          )}
                        </>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => remove(r.review_id)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
