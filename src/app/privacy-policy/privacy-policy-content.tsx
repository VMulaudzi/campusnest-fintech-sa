import { GrowLinkMark } from "@/components/grow-link-mark";

/*
 * The privacy policy text lives here once. Both the Next.js page
 * (./page.tsx) and the legacy TanStack route (src/routes/privacy-policy.tsx)
 * render it, so the two can never disagree while the migration is running.
 */

export const PRIVACY_POLICY_TITLE = "POPIA Privacy Policy — Grow-Link";
export const PRIVACY_POLICY_DESCRIPTION =
  "How Grow-Link collects, uses, shares, secures and deletes student personal information under South Africa's POPIA.";

// TODO: replace with the registered Information Officer's details.
const INFO_OFFICER = {
  name: "Information Officer (to be confirmed)",
  email: "privacy@grow-link.co.za",
  phone: "To be confirmed",
};

const SECTIONS: Array<{ title: string; body: React.ReactNode }> = [
  {
    title: "1. Who we are",
    body: (
      <>
        <p>
          Grow-Link is the responsible party for personal information processed on this platform,
          including Student Living, FundConnect/Nexus and Grow-Link Pay.
        </p>
        <p>
          <strong>Information Officer:</strong> {INFO_OFFICER.name} ·{" "}
          <a className="underline" href={`mailto:${INFO_OFFICER.email}`}>
            {INFO_OFFICER.email}
          </a>{" "}
          · {INFO_OFFICER.phone}
        </p>
      </>
    ),
  },
  {
    title: "2. What we collect",
    body: (
      <ul className="list-disc space-y-1 pl-6">
        <li>
          Identity: name, ID or passport number, a copy of your ID document (only with your
          consent), date of birth.
        </li>
        <li>Contact: email, phone number, next of kin.</li>
        <li>
          Study and funding: university, student number, course, funder (e.g. NSFAS, SAFCOL),
          allowances and payments.
        </li>
        <li>
          Residence: room and bed, lease, rent, maintenance reports, photos, bus notifications,
          internet speed tests.
        </li>
        <li>
          Special information (health or disability) only if you choose to tell us, and only to
          support you.
        </li>
        <li>Technical: sign-in records, device and browser, used for security.</li>
      </ul>
    ),
  },
  {
    title: "3. Why we use it (and our legal basis)",
    body: (
      <ul className="list-disc space-y-1 pl-6">
        <li>To house you and manage your lease — to perform our agreement with you.</li>
        <li>
          To approve and release funding with your university and funder — your consent and our
          agreement.
        </li>
        <li>
          To verify your identity and prevent fraud — legitimate interest and legal obligation.
        </li>
        <li>To send opportunity alerts — only with your separate, optional consent.</li>
      </ul>
    ),
  },
  {
    title: "4. Who we share it with",
    body: (
      <>
        <p>
          Only what each party needs: your university (approvals and student review), your funder
          (eligibility and payments), your landlord and their team (housing and maintenance),
          contractors (only the job details), and our banking partner (to release payments). We
          never sell your information.
        </p>
        <p>
          Some service providers (hosting, email, AI assistance) may store data outside South
          Africa. We only use providers in countries or under agreements that give protection
          comparable to POPIA.
        </p>
      </>
    ),
  },
  {
    title: "5. Your consent",
    body: (
      <p>
        Students choose their consents in the Student Portal before first use and whenever this
        policy changes. Each choice is recorded with the date, policy version and device. Optional
        consents can be withdrawn at any time on the <strong>My privacy</strong> page.
      </p>
    ),
  },
  {
    title: "6. How long we keep it",
    body: (
      <ul className="list-disc space-y-1 pl-6">
        <li>
          ID document copies: 12 months after you leave the residence or your application closes,
          then deleted.
        </li>
        <li>Payment and tax records: 5 years, as the law requires.</li>
        <li>Maintenance and lease records: 3 years after your lease ends.</li>
      </ul>
    ),
  },
  {
    title: "7. How we protect it",
    body: (
      <p>
        ID documents are kept in private storage, opened only through links that expire after 5
        minutes, and every view is logged. Access is limited by role: you, Grow-Link staff who need
        it, and staff of your own university. If a breach affects you, we will tell you and the
        Information Regulator as soon as reasonably possible.
      </p>
    ),
  },
  {
    title: "8. Your rights",
    body: (
      <>
        <p>
          You may ask for a copy of your information, ask us to correct or delete it, object to a
          use, or withdraw consent. Use the My privacy page in the Student Portal or email the
          Information Officer. We aim to respond within 30 days.
        </p>
        <p>
          You may also complain to the Information Regulator:{" "}
          <a
            className="underline"
            href="https://inforegulator.org.za"
            target="_blank"
            rel="noreferrer"
          >
            inforegulator.org.za
          </a>{" "}
          · complaints.IR@inforegulator.org.za.
        </p>
      </>
    ),
  },
  {
    title: "9. Changes to this policy",
    body: (
      <p>
        When we change this policy we update the version below and ask students to confirm their
        choices again.
      </p>
    ),
  },
];

/** Page body without the site frame. `logoSrc` lets each framework pass a logo URL it can serve. */
export function PrivacyPolicyContent({ logoSrc }: { logoSrc?: string }) {
  return (
    <>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6">
          <GrowLinkMark size="lg" className="mb-6" src={logoSrc} />
          <p className="text-xs uppercase tracking-wider text-primary-foreground/70">
            Legal · POPIA
          </p>
          <h1 className="mt-3 font-serif text-4xl font-semibold sm:text-5xl">Privacy Policy</h1>
          <p className="mt-4 max-w-2xl text-primary-foreground/80">
            How we collect, use, share, protect and delete your personal information under the
            Protection of Personal Information Act (POPIA).
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl space-y-10 px-4 py-16 sm:px-6">
        {SECTIONS.map((s) => (
          <div key={s.title} className="space-y-3">
            <h2 className="font-serif text-2xl font-semibold text-primary">{s.title}</h2>
            <div className="space-y-3 text-muted-foreground">{s.body}</div>
          </div>
        ))}
        <div className="rounded-xl border border-border bg-secondary/60 p-6 text-sm text-muted-foreground">
          <p className="font-semibold text-foreground">Version 2026-10-05</p>
          <p className="mt-1">
            This page is not legal advice and should be reviewed by a qualified compliance
            professional.
          </p>
        </div>
      </section>
    </>
  );
}
