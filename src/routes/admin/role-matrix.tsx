import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  MODULE_ACCESS,
  MODULE_WRITE,
  PATH_TO_MODULE,
  ROLE_LABELS,
  type AppRole,
  type ModuleKey,
} from "@/lib/rbac";

export const Route = createFileRoute("/admin/role-matrix")({
  head: () => ({
    meta: [
      { title: "Staff role matrix — Grow-Link" },
      { name: "description", content: "See which staff role can view or edit each admin page." },
      { property: "og:title", content: "Staff role matrix — Grow-Link" },
      {
        property: "og:description",
        content: "See which staff role can view or edit each admin page.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RoleMatrixPage,
});

const ROLES = Object.keys(ROLE_LABELS).filter((r) => r !== "student") as AppRole[];

const pretty = (k: string) => k.replace(/[-_]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function level(m: ModuleKey, r: AppRole): "edit" | "view" | "none" {
  if (r === "super_admin") return "edit";
  const write = MODULE_WRITE[m] ?? MODULE_ACCESS[m];
  if (write.includes(r)) return "edit";
  if (MODULE_ACCESS[m].includes(r)) return "view";
  return "none";
}

function RoleMatrixPage() {
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const byModule = new Map<ModuleKey, string[]>();
    for (const [path, m] of Object.entries(PATH_TO_MODULE)) {
      byModule.set(m, [...(byModule.get(m) ?? []), path]);
    }
    return (Object.keys(MODULE_ACCESS) as ModuleKey[])
      .map((m) => ({ m, pages: byModule.get(m) ?? [] }))
      .filter(({ m, pages }) => {
        const s = q.trim().toLowerCase();
        return !s || m.includes(s) || pages.some((p) => p.includes(s));
      });
  }, [q]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Staff role matrix</h1>
        <p className="text-sm text-muted-foreground">
          Which role can edit or only view each admin page. Super admins can always edit everything.
          Landlords, contractors and universities only ever see their own records.
        </p>
      </div>
      <Card>
        <CardHeader className="gap-2">
          <CardTitle className="text-base">Pages and roles</CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1">
              <Badge>Edit</Badge> can change
            </span>
            <span className="flex items-center gap-1">
              <Badge variant="secondary">View</Badge> read only
            </span>
            <span className="flex items-center gap-1">
              <span className="text-muted-foreground">—</span> no access
            </span>
          </CardDescription>
          <Input
            placeholder="Search a page, e.g. maintenance"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="max-w-sm"
            aria-label="Search pages"
          />
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="sticky left-0 z-10 bg-muted p-2 text-left font-medium">
                  Area / pages
                </th>
                {ROLES.map((r) => (
                  <th key={r} className="p-2 text-center text-xs font-medium whitespace-nowrap">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ m, pages }) => (
                <tr key={m} className="border-t">
                  <td className="sticky left-0 z-10 min-w-56 bg-background p-2 align-top">
                    <div className="font-medium">{pretty(m)}</div>
                    {pages.length > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {pages.map(pretty).join(", ")}
                      </div>
                    )}
                  </td>
                  {ROLES.map((r) => {
                    const l = level(m, r);
                    return (
                      <td key={r} className="p-2 text-center">
                        {l === "edit" ? (
                          <Badge>Edit</Badge>
                        ) : l === "view" ? (
                          <Badge variant="secondary">View</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
