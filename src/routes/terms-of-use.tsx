import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import {
  TERMS_OF_USE_DESCRIPTION as DESC,
  TERMS_OF_USE_TITLE as TITLE,
  TermsOfUseContent,
} from "@/app/terms-of-use/terms-of-use-content";

// Legacy TanStack route. The page content is shared with the Next.js page in
// src/app/terms-of-use/; delete this file when the Next.js app takes over.
export const Route = createFileRoute("/terms-of-use")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsOfUse,
});

function TermsOfUse() {
  return (
    <SiteLayout>
      <TermsOfUseContent />
    </SiteLayout>
  );
}
