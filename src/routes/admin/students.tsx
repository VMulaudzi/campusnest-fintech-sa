import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Workflow, UserPlus, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { StudentHousingFlowDialog } from "@/components/student-housing-flow-dialog";
import { useMyBuildings } from "@/lib/my-buildings";
import { findExistingPlacement, raisePlacementConflict, placementConflictMessage } from "@/lib/placement-conflicts";
import { useCan } from "@/lib/rbac";

export const Route = createFileRoute("/admin/students")({
  head: () => ({ meta: [{ title: "Resident students — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string; first_name: string; last_name: string; id_number: string | null;
  email: string | null; student_number: string | null; course: string | null;
  year_of_study: number | null; nsfas_reference: string | null;
};

function Page() {
  const campuses = useFkOptions("campuses", "name");
  const { has, isSuper } = useCan();
  // Providers may correct details of students living in their residences,
  // but only administrators may remove a student record entirely.
  const mayDelete = isSuper || has("campus_admin") || has("manager");
  const [flowFor, setFlowFor] = useState<Row | null>(null);
  const fields: FieldDef[] = [
    { name: "first_name", label: "First name", required: true },
    { name: "last_name", label: "Last name", required: true },
    { name: "id_number", label: "ID number" },
    { name: "email", label: "Email" },
    { name: "phone", label: "Phone" },
    { name: "campus_id", label: "Campus", type: "select", options: campuses.data ?? [] },
    { name: "student_number", label: "Student number" },
    { name: "course", label: "Course" },
    { name: "year_of_study", label: "Year of study", type: "number" },
    { name: "nsfas_reference", label: "NSFAS reference" },
  ];
  return (
    <div>
      <PageHeader title="Resident students" description="Student master data across all campuses. Approve, allocate and run intake from one place." />

      <Tabs defaultValue="list">
        <TabsList className="mb-4">
          <TabsTrigger value="list">Resident students</TabsTrigger>
          <TabsTrigger value="add">Add student</TabsTrigger>
        </TabsList>

        <TabsContent value="list">
          <CrudTable<Row>
            table="students" title="Students" fields={fields}
            deletable={mayDelete}
            searchPlaceholder="Search name, student number, email…"
            searchText={(r) => [r.first_name, r.last_name, r.student_number, r.email, r.id_number, r.course].filter(Boolean).join(" ")}
            exportFilename="resident-students"
            exportColumns={[
              { header: "First name", value: (r) => r.first_name },
              { header: "Last name", value: (r) => r.last_name },
              { header: "Student #", value: (r) => r.student_number ?? "" },
              { header: "ID #", value: (r) => r.id_number ?? "" },
              { header: "Email", value: (r) => r.email ?? "" },
              { header: "Course", value: (r) => r.course ?? "" },
              { header: "Year of study", value: (r) => r.year_of_study ?? "" },
              { header: "NSFAS reference", value: (r) => r.nsfas_reference ?? "" },
            ]}

            rowActions={(r) => (
              <Button
                size="sm"
                variant="outline"
                className="h-7"
                onClick={() => setFlowFor(r)}
              >
                <Workflow className="mr-1.5 h-3.5 w-3.5" /> Housing
              </Button>
            )}
            columns={[
              { header: "Name", render: (r) => <span className="font-medium">{r.first_name} {r.last_name}</span> },
              { header: "Student #", render: (r) => r.student_number ?? "—" },
              { header: "ID #", render: (r) => r.id_number ?? "—" },
              { header: "Course", render: (r) => r.course ?? "—" },
              { header: "NSFAS", render: (r) => r.nsfas_reference ?? "—" },
            ]}
          />
        </TabsContent>

        <TabsContent value="add">
          <AddStudentByProvider campusOptions={campuses.data ?? []} />
        </TabsContent>
      </Tabs>

      {flowFor && <StudentHousingFlowDialog student={flowFor} onClose={() => setFlowFor(null)} />}
    </div>
  );
}

/**
 * Residence-scoped intake: a provider adds a student straight onto one of the
 * buildings they manage. If the student is already housed in another residence
 * on the platform, the record is kept but a placement conflict is raised for
 * the administrator (and university housing official) instead of a placement.
 */
function AddStudentByProvider({ campusOptions }: { campusOptions: Array<{ value: string; label: string }> }) {
  const qc = useQueryClient();
  const buildings = useMyBuildings();
  const [form, setForm] = useState({
    first_name: "", last_name: "", email: "", phone: "",
    student_number: "", id_number: "", course: "", campus_id: "",
  });
  const [buildingId, setBuildingId] = useState("");
  const [conflict, setConflict] = useState<string | null>(null);

  const options = useMemo(() => buildings.data?.buildings ?? [], [buildings.data]);

  const existingQ = useQuery({
    queryKey: ["student_lookup", form.student_number, form.email],
    enabled: form.student_number.length > 2 || form.email.length > 4,
    queryFn: async () => {
      let q = supabase.from("students").select("id, first_name, last_name, student_number, email").limit(5);
      q = form.student_number ? q.eq("student_number", form.student_number) : q.eq("email", form.email);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      if (!form.first_name || !form.last_name) throw new Error("First and last name are required");
      if (!buildingId) throw new Error("Pick the residence this student belongs to");
      setConflict(null);

      const match = (existingQ.data ?? [])[0];
      let studentId = match?.id as string | undefined;

      if (!studentId) {
        const { data, error } = await supabase
          .from("students")
          .insert({
            first_name: form.first_name,
            last_name: form.last_name,
            email: form.email || null,
            phone: form.phone || null,
            student_number: form.student_number || null,
            id_number: form.id_number || null,
            course: form.course || null,
            campus_id: form.campus_id || null,
          } as never)
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        studentId = (data as { id: string }).id;
      }

      const existing = await findExistingPlacement(studentId);
      if (existing && existing.accommodationId !== buildingId) {
        await raisePlacementConflict({
          studentId,
          existing,
          requestedAccommodationId: buildingId,
          reason: `Student is already placed at ${existing.accommodationName} (${existing.leaseStart} → ${existing.leaseEnd}) and was added to another residence.`,
        });
        return { conflicted: true, existing };
      }
      return { conflicted: false, existing: null };
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["crud", "students"] });
      void qc.invalidateQueries({ queryKey: ["allocation_conflicts"] });
      if (res.conflicted && res.existing) {
        const msg = placementConflictMessage(res.existing, true);
        setConflict(msg);
        toast.warning("Placement conflict raised");
      } else {
        toast.success("Student added to your residence");
        setForm({ first_name: "", last_name: "", email: "", phone: "", student_number: "", id_number: "", course: "", campus_id: "" });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlus className="h-4 w-4" /> Add a student to your residence
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs">First name</Label>
            <Input value={form.first_name} onChange={set("first_name")} />
          </div>
          <div>
            <Label className="text-xs">Last name</Label>
            <Input value={form.last_name} onChange={set("last_name")} />
          </div>
          <div>
            <Label className="text-xs">Student number</Label>
            <Input value={form.student_number} onChange={set("student_number")} />
          </div>
          <div>
            <Label className="text-xs">ID number</Label>
            <Input value={form.id_number} onChange={set("id_number")} />
          </div>
          <div>
            <Label className="text-xs">Email</Label>
            <Input type="email" value={form.email} onChange={set("email")} />
          </div>
          <div>
            <Label className="text-xs">Phone</Label>
            <Input value={form.phone} onChange={set("phone")} />
          </div>
          <div>
            <Label className="text-xs">Course</Label>
            <Input value={form.course} onChange={set("course")} />
          </div>
          <div>
            <Label className="text-xs">Campus</Label>
            <Select value={form.campus_id} onValueChange={(v) => setForm((f) => ({ ...f, campus_id: v }))}>
              <SelectTrigger><SelectValue placeholder="Select campus" /></SelectTrigger>
              <SelectContent>
                {campusOptions.map((c) => (
                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Residence</Label>
            <Select value={buildingId} onValueChange={setBuildingId}>
              <SelectTrigger><SelectValue placeholder="Select one of your residences" /></SelectTrigger>
              <SelectContent>
                {options.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {(existingQ.data ?? []).length > 0 && (
          <p className="text-xs text-muted-foreground">
            Matching record found — this student will be linked instead of duplicated.
          </p>
        )}

        {conflict && (
          <div className="flex gap-2 rounded-md border border-warning/40 bg-warning-soft/40 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>{conflict}</span>
          </div>
        )}

        <Button onClick={() => add.mutate()} disabled={add.isPending}>
          {add.isPending ? "Adding…" : "Add student"}
        </Button>
      </CardContent>
    </Card>
  );
}
