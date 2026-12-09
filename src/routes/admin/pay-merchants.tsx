import { createFileRoute } from "@tanstack/react-router";
import { PayMerchantsManager } from "@/components/pay-merchants-manager";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/admin/pay-merchants")({
  head: () => ({
    meta: [
      { title: "Merchants — Grow-Link Pay" },
      {
        name: "description",
        content:
          "View and manage the merchants registered to receive Grow-Link Pay student funding payments.",
      },
      { property: "og:title", content: "Merchants — Grow-Link Pay" },
      {
        property: "og:description",
        content: "View and manage registered Grow-Link Pay merchants and their payment details.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PayMerchantsPage,
});

function PayMerchantsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Merchants"
        description="View imported merchants, confirm their details and manage who can receive Grow-Link Pay payments."
      />
      <PayMerchantsManager />
    </div>
  );
}
