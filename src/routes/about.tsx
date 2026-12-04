import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import {
  ABOUT_DESCRIPTION,
  ABOUT_OG_DESCRIPTION,
  ABOUT_OG_TITLE,
  ABOUT_TITLE,
  AboutContent,
} from "@/app/about/about-content";

// Legacy TanStack route; content is shared with src/app/about/. Delete when Next.js takes over.
export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: ABOUT_TITLE },
      { name: "description", content: ABOUT_DESCRIPTION },
      { property: "og:title", content: ABOUT_OG_TITLE },
      { property: "og:description", content: ABOUT_OG_DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: About,
});

function About() {
  return (
    <SiteLayout>
      <AboutContent />
    </SiteLayout>
  );
}
