import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import {
  PRIVACY_POLICY_DESCRIPTION as DESC,
  PRIVACY_POLICY_TITLE as TITLE,
  PrivacyPolicyContent,
} from "@/app/privacy-policy/privacy-policy-content";

// Legacy TanStack route. The page content is shared with the Next.js page in
// src/app/privacy-policy/; delete this file when the Next.js app takes over.
export const Route = createFileRoute("/privacy-policy")({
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
  component: PrivacyPolicy,
});

function PrivacyPolicy() {
  return (
    <SiteLayout>
      <PrivacyPolicyContent />
    </SiteLayout>
  );
}
