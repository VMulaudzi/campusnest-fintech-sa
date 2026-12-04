import type { Metadata } from "next";
import { SiteLayout } from "@/components/shared/site-layout";
import { BRAND_LOGO_PATH } from "@/lib/brand";
import {
  TERMS_OF_USE_DESCRIPTION,
  TERMS_OF_USE_TITLE,
  TermsOfUseContent,
} from "./terms-of-use-content";

export const metadata: Metadata = {
  title: TERMS_OF_USE_TITLE,
  description: TERMS_OF_USE_DESCRIPTION,
  openGraph: { title: TERMS_OF_USE_TITLE, description: TERMS_OF_USE_DESCRIPTION, type: "website" },
  twitter: { card: "summary" },
};

export default function TermsOfUsePage() {
  return (
    <SiteLayout>
      <TermsOfUseContent logoSrc={BRAND_LOGO_PATH} />
    </SiteLayout>
  );
}
