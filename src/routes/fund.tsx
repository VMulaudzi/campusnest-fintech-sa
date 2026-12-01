import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/fund")({
  beforeLoad: () => {
    throw redirect({ to: "/pay" });
  },
});
