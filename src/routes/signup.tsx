import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * The site has exactly ONE authentication page: /auth.
 * This legacy path stays only so old links and bookmarks keep working.
 */
export const Route = createFileRoute("/signup")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/auth", search: { mode: "signup" as const }, replace: true });
  },
});
