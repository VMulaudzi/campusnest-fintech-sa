import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { AccreditationOutcomesReport } from "@/components/accreditation-outcomes-report";
import { AccreditationTrendsReport } from "@/components/accreditation-trends";

export const Route = createFileRoute("/admin/accreditation/reports")({
  head: () => ({
    meta: [
      { title: "Accreditation results & reports — accredited, conditional, rejected | Grow-Link" },
      { name: "description", content: "Dashboard of accredited, conditionally accredited and rejected residences, with the items residences most often fail on and yearly trends." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Accreditation results & reports — Grow-Link" },
      { property: "og:description", content: "Accredited, conditionally accredited and rejected residences, common items not met, and yearly trends." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireModule module="accreditation">
      <ReportsPage />
    </RequireModule>
  ),
});

function ReportsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Accreditation results & reports"
        description="See which residences are accredited, conditionally accredited or rejected, filter the report, and find the items residences most often do not qualify on."
      />
      <AccreditationOutcomesReport title="Accreditation results across all residences" />
      <AccreditationTrendsReport title="Accreditation trends across all residences" />
    </div>
  );
}
