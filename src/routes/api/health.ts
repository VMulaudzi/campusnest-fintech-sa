import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const configured = Boolean(
          process.env.DATABASE_URL &&
          process.env.CLERK_SECRET_KEY &&
          process.env.CLERK_PUBLISHABLE_KEY,
        );
        return Response.json({
          ok: true,
          platform: "owned-node",
          database: configured ? "configured" : "not-configured",
          auth: configured ? "clerk-configured" : "not-configured",
        });
      },
    },
  },
});
