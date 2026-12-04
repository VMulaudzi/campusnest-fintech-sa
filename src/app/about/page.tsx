import type { Metadata } from "next";
import { SiteLayout } from "@/components/shared/site-layout";
import { BRAND_LOGO_PATH } from "@/lib/brand";
import {
  ABOUT_DESCRIPTION,
  ABOUT_OG_DESCRIPTION,
  ABOUT_OG_TITLE,
  ABOUT_TITLE,
  AboutContent,
} from "./about-content";

export const metadata: Metadata = {
  title: ABOUT_TITLE,
  description: ABOUT_DESCRIPTION,
  openGraph: { title: ABOUT_OG_TITLE, description: ABOUT_OG_DESCRIPTION, type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function AboutPage() {
  return (
    <SiteLayout>
      <AboutContent logoSrc={BRAND_LOGO_PATH} />
    </SiteLayout>
  );
}
