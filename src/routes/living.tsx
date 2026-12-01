import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";

export const Route = createFileRoute("/living")({
  component: () => (
    <SiteLayout>
      <Outlet />
    </SiteLayout>
  ),
});
