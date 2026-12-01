import { createFileRoute, Link } from "@tanstack/react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Home, Wrench, FileText, Wallet, GraduationCap } from "lucide-react";

export const Route = createFileRoute("/admin/student-preview")({
  head: () => ({
    meta: [
      { title: "Student view preview — Grow-Link Admin" },
      { name: "description", content: "Read-only layout preview of the Grow-Link student portal, with no records loaded." },
      { property: "og:title", content: "Student view preview — Grow-Link Admin" },
      { property: "og:description", content: "Read-only layout preview of the student portal experience." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentPreviewPage,
});

const SECTIONS = [
  { icon: GraduationCap, title: "Student profile", body: "Name, student number and institution appear here for the signed-in student." },
  { icon: Home, title: "Accommodation", body: "Residence, room and bed, lease dates and lease acceptance status." },
  { icon: Wallet, title: "Funding", body: "Funder, disbursements and any outstanding balance." },
  { icon: Wrench, title: "My maintenance requests", body: "Requests the student logged, with category, status and dates." },
  { icon: FileText, title: "My asset verification reports", body: "Intake and exit reports, acknowledgements and PDF downloads." },
];

function StudentPreviewPage() {
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl font-semibold">Student view preview</h1>

      <Alert>
        <AlertTitle>Layout preview only</AlertTitle>
        <AlertDescription>
          This page shows the structure of the student portal. No records are loaded here. To view a real
          student's data, use{" "}
          <Link to="/admin/students" className="text-primary underline underline-offset-2">Students</Link>.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.title}>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2"><s.icon className="h-4 w-4" /> Section</CardDescription>
              <CardTitle className="text-base">{s.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{s.body}</CardContent>
          </Card>
        ))}
      </div>

      <Button asChild variant="outline" size="sm"><Link to="/portal">Open the live student portal</Link></Button>
    </div>
  );
}
