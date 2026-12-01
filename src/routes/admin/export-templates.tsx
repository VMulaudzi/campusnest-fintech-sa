import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Copy, Pencil, RefreshCw, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  listTemplateScopes,
  loadTemplates,
  saveTemplates,
  type ExportTemplate,
} from "@/components/export-template-dialog";

export const Route = createFileRoute("/admin/export-templates")({
  head: () => ({
    meta: [
      { title: "Export templates — Grow-Link" },
      {
        name: "description",
        content: "Rename, duplicate and delete the saved CSV and PDF export templates used across Grow-Link reports.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const SCOPE_LABELS: Record<string, string> = {
  "opportunity-analytics": "Opportunity analytics",
};

const scopeLabel = (scope: string) =>
  SCOPE_LABELS[scope] ?? scope.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

type Row = ExportTemplate & { scope: string };

function Page() {
  const [rows, setRows] = useState<Row[]>([]);
  const [renaming, setRenaming] = useState<Row | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<Row | null>(null);

  const refresh = () => {
    const all = listTemplateScopes().flatMap((scope) =>
      loadTemplates(scope).map((t) => ({ ...t, scope })),
    );
    setRows(all);
  };

  useEffect(refresh, []);

  const grouped = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) {
      map.set(row.scope, [...(map.get(row.scope) ?? []), row]);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const writeScope = (scope: string, next: ExportTemplate[]) => {
    saveTemplates(
      scope,
      next.sort((a, b) => a.name.localeCompare(b.name)),
    );
    refresh();
  };

  const handleRename = () => {
    if (!renaming) return;
    const name = renameValue.trim();
    if (!name) return toast.error("Enter a template name.");
    const current = loadTemplates(renaming.scope);
    if (name !== renaming.name && current.some((t) => t.name === name)) {
      return toast.error("A template with that name already exists in this report.");
    }
    writeScope(
      renaming.scope,
      current.map((t) => (t.name === renaming.name ? { ...t, name } : t)),
    );
    toast.success(`Renamed to “${name}”`);
    setRenaming(null);
  };

  const handleDuplicate = (row: Row) => {
    const current = loadTemplates(row.scope);
    let name = `${row.name} (copy)`;
    let n = 2;
    while (current.some((t) => t.name === name)) name = `${row.name} (copy ${n++})`;
    writeScope(row.scope, [...current, { name, selection: row.selection }]);
    toast.success(`Duplicated as “${name}”`);
  };

  const handleDelete = () => {
    if (!deleting) return;
    writeScope(
      deleting.scope,
      loadTemplates(deleting.scope).filter((t) => t.name !== deleting.name),
    );
    toast.success(`Deleted “${deleting.name}”`);
    setDeleting(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Export templates"
        description="Rename, duplicate or delete the saved column, KPI and branding presets used by your CSV and PDF exports."
        actions={
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
        }
      />

      {grouped.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            No saved export templates yet. Open a report (for example Opportunity analytics), choose{" "}
            <span className="font-medium">Export template</span>, and save a selection — it will appear here.
          </CardContent>
        </Card>
      ) : (
        grouped.map(([scope, list]) => (
          <Card key={scope}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <SlidersHorizontal className="h-4 w-4" /> {scopeLabel(scope)}
                <Badge variant="secondary" className="ml-1 font-normal">
                  {list.length} {list.length === 1 ? "template" : "templates"}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Template</TableHead>
                    <TableHead>KPIs</TableHead>
                    <TableHead>Funnel stages</TableHead>
                    <TableHead>Columns</TableHead>
                    <TableHead>Branding</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((row) => (
                    <TableRow key={`${row.scope}:${row.name}`}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell>{row.selection.kpis?.length ?? 0}</TableCell>
                      <TableCell>{row.selection.stages?.length ?? 0}</TableCell>
                      <TableCell>{row.selection.columns?.length ?? 0}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.selection.branding?.brandName ?? "Default"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Rename ${row.name}`}
                            onClick={() => {
                              setRenaming(row);
                              setRenameValue(row.name);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Duplicate ${row.name}`}
                            onClick={() => handleDuplicate(row)}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${row.name}`}
                            onClick={() => setDeleting(row)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ))
      )}

      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename template</DialogTitle>
            <DialogDescription>
              This only changes the name — the saved KPIs, funnel stages, columns and branding stay the same.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label className="text-xs" htmlFor="rename-template">
              Template name
            </Label>
            <Input
              id="rename-template"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleRename()}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button onClick={handleRename}>Save name</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the saved export preset from this browser. Reports themselves are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
