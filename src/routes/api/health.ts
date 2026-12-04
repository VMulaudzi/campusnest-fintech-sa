import { createFileRoute } from "@tanstack/react-router";
import { getHealthStatus } from "@/server/platform/health";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => Response.json(getHealthStatus("owned-node")),
    },
  },
});
