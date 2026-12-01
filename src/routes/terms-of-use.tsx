import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { GrowLinkMark } from "@/components/grow-link-mark";

export const Route = createFileRoute("/terms-of-use")({
  head: () => ({
    meta: [
      { title: "Terms of Use & Disclaimer — Grow-Link" },
      { name: "description", content: "Grow-Link terms of use, third-party data disclaimer, and limitation of liability." },
      { property: "og:title", content: "Terms of Use & Disclaimer — Grow-Link" },
      { property: "og:description", content: "Grow-Link terms of use, third-party data disclaimer, and limitation of liability." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsOfUse,
});

function TermsOfUse() {
  return (
    <SiteLayout>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6">
          <GrowLinkMark size="lg" className="mb-6" />
          <p className="text-xs uppercase tracking-wider text-primary-foreground/70">Legal</p>
          <h1 className="mt-3 font-serif text-4xl font-semibold sm:text-5xl">
            Terms of Use & Disclaimer
          </h1>
          <p className="mt-4 max-w-2xl text-primary-foreground/80">
            These terms describe how the Grow-Link platform may be used, how we rely on third-party information, and the limits of our responsibility.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-10 px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-border bg-card p-6 shadow-soft">
          <p className="text-sm text-muted-foreground">
            This page is maintained by Grow-Link to answer common legal and liability questions about the platform.
            It is not legal advice. If you need advice tailored to your situation, please speak to a qualified legal professional.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">1. Acceptance of terms</h2>
          <p className="text-muted-foreground">
            By accessing or using the Grow-Link platform, website, and any related services (together, the “Platform”), you agree to be bound by these Terms of Use and Disclaimer. If you do not agree with any part of these terms, please do not use the Platform.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">2. Third-party information</h2>
          <p className="text-muted-foreground">
            Grow-Link aggregates and displays information from a range of third-party sources, including but not limited to accommodation providers, universities, funders, employers, public bursary databases, government listings, and other external platforms. This information is provided for convenience and general reference only.
          </p>
          <p className="text-muted-foreground">
            We do not check, verify, endorse, or guarantee the accuracy, completeness, reliability, currency, or legality of any third-party data made available through the Platform. The presence of any listing, opportunity, residence, funder, or other information does not mean that Grow-Link has validated it.
          </p>
          <p className="text-muted-foreground">
            Users should always independently verify any information before acting on it, especially where financial, legal, academic, accommodation, or safety decisions are involved.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">3. No liability</h2>
          <p className="text-muted-foreground">
            To the fullest extent permitted by applicable law, Grow-Link and its directors, employees, agents, partners, and affiliates accept no liability whatsoever for any loss, damage, claim, expense, or harm of any kind arising out of or in connection with:
          </p>
          <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
            <li>your use of, or inability to use, the Platform;</li>
            <li>any third-party information, content, or listings displayed on the Platform;</li>
            <li>any decision or action you take based on information found on the Platform;</li>
            <li>any dealings, agreements, or disputes between you and any third party introduced or connected through the Platform;</li>
            <li>any technical issues, interruptions, errors, viruses, or security breaches affecting the Platform; and</li>
            <li>any other matter relating to the Platform or these terms.</li>
          </ul>
          <p className="text-muted-foreground">
            This limitation applies whether the claim is based on contract, delict, negligence, strict liability, or any other legal theory, and even if we have been advised of the possibility of such loss or damage.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">4. User responsibility</h2>
          <p className="text-muted-foreground">
            Users remain solely and entirely responsible for their own decisions, actions, and outcomes when using the Platform. You must satisfy yourself of the accuracy and suitability of any information before relying on it, and you must comply with all applicable laws, rules, institutional policies, and contractual obligations when interacting with other users or third parties through the Platform.
          </p>
          <p className="text-muted-foreground">
            Students, providers, funders, employers, and other users are responsible for ensuring that any information they submit to the Platform is accurate, complete, and lawful. Grow-Link is not responsible for verifying user-submitted content.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">5. Consent to third-party sharing</h2>
          <p className="text-muted-foreground">
            By using the Platform, you consent to Grow-Link sharing your information with third parties where this is necessary for matching, verification, and decision-making. This includes sharing information with accommodation providers, universities, bursary funders, employers, and service providers in connection with applications, allocations, funding, opportunities, maintenance, and asset verifications.
          </p>
          <p className="text-muted-foreground">
            When you create an account, you are asked to confirm this consent explicitly. Your consent is recorded with a timestamp and version. You may withdraw your consent by closing your account, but information already shared with a third party in connection with an active process may continue to be used by that third party under its own terms and policies.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">6. Shared responsibility</h2>
          <p className="text-muted-foreground">
            The Grow-Link platform provides infrastructure, tools, and connectivity. Where the platform surfaces data or enables connections between users and third parties, the actual products, services, funding, accommodation, or employment remain the responsibility of the relevant third-party provider or user. Grow-Link is a platform operator, not a party to those relationships.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">7. Intellectual property</h2>
          <p className="text-muted-foreground">
            All content, branding, software, and materials on the Platform are owned by or licensed to Grow-Link and are protected by applicable intellectual property laws. You may not copy, reproduce, distribute, or create derivative works from any part of the Platform without our prior written consent.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">8. Changes to these terms</h2>
          <p className="text-muted-foreground">
            We may update these Terms of Use and Disclaimer from time to time. The current version will always be available on this page. Continued use of the Platform after any changes means you accept the updated terms.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">9. Contact us</h2>
          <p className="text-muted-foreground">
            If you have any questions about these terms, please contact us at <a href="mailto:hello@grow-link.co.za" className="text-primary underline underline-offset-2">hello@grow-link.co.za</a>.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-secondary/60 p-6 text-sm text-muted-foreground">
          <p className="font-semibold text-foreground">Last updated</p>
          <p className="mt-1">1 August 2026</p>
        </div>
      </section>
    </SiteLayout>
  );
}
