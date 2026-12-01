import { createFileRoute, redirect } from "@tanstack/react-router";
import { resolveLandingPath } from "@/lib/rbac";

export const Route = createFileRoute("/admin/")({
  ssr: false,
  beforeLoad: async () => {
    // /admin is only a shell. Always send its visitors to the first useful
    // screen for their role instead of rendering an empty outlet.
    throw redirect({ to: await resolveLandingPath() });
  },
  head: () => ({
    meta: [
      { title: "Opening your portal — Grow-Link" },
      { name: "description", content: "Open the Grow-Link console for your role." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => null,
});
