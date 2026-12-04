import type { Metadata } from "next";
import { SiteLayout } from "@/components/shared/site-layout";
import { BRAND_LOGO_PATH } from "@/lib/brand";
import {
  PRIVACY_POLICY_DESCRIPTION,
  PRIVACY_POLICY_TITLE,
  PrivacyPolicyContent,
} from "./privacy-policy-content";

export const metadata: Metadata = {
  title: PRIVACY_POLICY_TITLE,
  description: PRIVACY_POLICY_DESCRIPTION,
  openGraph: { title: PRIVACY_POLICY_TITLE, description: PRIVACY_POLICY_DESCRIPTION, type: "website" },
  twitter: { card: "summary" },
};

export default function PrivacyPolicyPage() {
  return (
    <SiteLayout>
      <PrivacyPolicyContent logoSrc={BRAND_LOGO_PATH} />
    </SiteLayout>
  );
}
