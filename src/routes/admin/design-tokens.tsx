import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/admin/design-tokens")({
  head: () => ({
    meta: [
      { title: "Design tokens & theme guide | Grow-Link" },
      {
        name: "description",
        content:
          "Grow-Link's deep-blue and green design tokens, status colours and usage rules for consistent UI work.",
      },
      { property: "og:title", content: "Design tokens & theme guide | Grow-Link" },
      {
        property: "og:description",
        content:
          "Reference for Grow-Link semantic colour tokens, surfaces, status colours and theme rules.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DesignTokensPage,
});

import violetBeforeLight from "@/assets/violet-before-light.png";
import violetAfterLight from "@/assets/violet-after-light.png";
import violetBeforeDark from "@/assets/violet-before-dark.png";
import violetAfterDark from "@/assets/violet-after-dark.png";

type VioletShot = { src: string; kind: "before" | "after"; theme: "Light" | "Dark"; alt: string };

const violetShots: VioletShot[] = [
  {
    src: violetBeforeLight,
    kind: "before",
    theme: "Light",
    alt: "Light theme, before: violet button unchanged on hover with a blue focus ring",
  },
  {
    src: violetAfterLight,
    kind: "after",
    theme: "Light",
    alt: "Light theme, after: violet button darkens on hover with a violet focus ring and halo",
  },
  {
    src: violetBeforeDark,
    kind: "before",
    theme: "Dark",
    alt: "Dark theme, before: violet button unchanged on hover with a blue focus ring",
  },
  {
    src: violetAfterDark,
    kind: "after",
    theme: "Dark",
    alt: "Dark theme, after: violet button lightens on hover with a violet focus ring and halo",
  },
];

const violetExamples = [
  {
    title: "Primary model call to action",
    when: "One per screen — “Open Nexus”, “Ask the coach”, “Generate matches”.",
    code: `<Button className="btn-violet">Open Nexus</Button>`,
  },
  {
    title: "Soft chip, icon tile or secondary action",
    when: "Insight badges, feature icon plates and low-emphasis buttons beside the primary CTA.",
    code: `<Button variant="ghost" className="btn-violet-soft">Regenerate</Button>
<span className="btn-violet-soft rounded-lg p-2"><Sparkles className="h-4 w-4" /></span>`,
  },
  {
    title: "Inline insight link",
    when: "Text links inside insight copy or coach responses.",
    code: `<Link to="/portal/nexus/coach" className="link-violet">Talk to the coach</Link>`,
  },
  {
    title: "Clickable recommendation card",
    when: "Match cards and opportunity tiles produced by the matching engine.",
    code: `<Link to="/opportunities/$id" params={{ id }}
  className="card-violet-interactive block rounded-xl border bg-card p-4">
  …
</Link>`,
  },
  {
    title: "Static violet surface",
    when: "Non-interactive Insight banners — no interaction utility needed.",
    code: `<div className="bg-violet-soft text-violet-soft-foreground rounded-lg p-3">Smart summary</div>`,
  },
];

type Swatch = { token: string; className: string; note: string };

const coreSwatches: Swatch[] = [
  {
    token: "primary",
    className: "bg-primary text-primary-foreground",
    note: "Deep blue. Primary actions, active nav.",
  },
  {
    token: "accent",
    className: "bg-accent text-accent-foreground",
    note: "Brand green. Highlights and emphasis.",
  },
  {
    token: "violet",
    className: "bg-violet text-violet-foreground",
    note: "Reserved for Nexus / insight surfaces only.",
  },
  {
    token: "violet-soft",
    className: "bg-violet-soft text-violet-soft-foreground",
    note: "Soft violet chips and icon plates.",
  },
  {
    token: "secondary",
    className: "bg-secondary text-secondary-foreground",
    note: "Quiet buttons and chips.",
  },
  {
    token: "muted",
    className: "bg-muted text-muted-foreground",
    note: "Meta text, table zebra, empty states.",
  },
  {
    token: "surface-tint",
    className: "bg-surface-tint text-foreground",
    note: "Tinted panels inside cards.",
  },
  { token: "card", className: "bg-card text-card-foreground border", note: "All raised surfaces." },
  { token: "background", className: "bg-background text-foreground border", note: "Page canvas." },
  { token: "border", className: "bg-border text-foreground", note: "Hairlines, dividers, inputs." },
];

const statusSwatches: Swatch[] = [
  {
    token: "success / success-soft",
    className: "bg-success text-success-foreground",
    note: "Approved, paid, verified.",
  },
  {
    token: "warning / warning-soft",
    className: "bg-warning text-warning-foreground",
    note: "Pending, expiring, action needed.",
  },
  {
    token: "destructive / destructive-soft",
    className: "bg-destructive text-destructive-foreground",
    note: "Rejected, overdue, delete.",
  },
  {
    token: "info / info-soft",
    className: "bg-info text-info-foreground",
    note: "Neutral notices and hints.",
  },
];

const softSwatches: Swatch[] = [
  {
    token: "success-soft",
    className: "bg-success-soft text-success-soft-foreground",
    note: "Badge / banner background.",
  },
  {
    token: "warning-soft",
    className: "bg-warning-soft text-warning-soft-foreground",
    note: "Badge / banner background.",
  },
  {
    token: "destructive-soft",
    className: "bg-destructive-soft text-destructive-soft-foreground",
    note: "Badge / banner background.",
  },
  {
    token: "info-soft",
    className: "bg-info-soft text-info-soft-foreground",
    note: "Badge / banner background.",
  },
];

const chartTokens = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];

function SwatchGrid({ items }: { items: Swatch[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((s) => (
        <div key={s.token} className="rounded-lg border overflow-hidden">
          <div
            className={`flex h-16 items-center justify-center text-xs font-medium ${s.className}`}
          >
            {s.token}
          </div>
          <p className="px-3 py-2 text-xs text-muted-foreground">{s.note}</p>
        </div>
      ))}
    </div>
  );
}

function DesignTokensPage() {
  return (
    <div className="container mx-auto max-w-5xl px-4 py-8">
      <PageHeader
        title="Design tokens & theme guide"
        description="The deep-blue and green palette every screen should use. Reference this before adding new UI."
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Ground rules</CardTitle>
            <CardDescription>
              Four rules keep the app consistent in light and dark mode.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <strong>1. Semantic tokens only.</strong> Never write{" "}
              <code className="rounded bg-muted px-1">text-white</code>,{" "}
              <code className="rounded bg-muted px-1">bg-black</code>,{" "}
              <code className="rounded bg-muted px-1">bg-blue-600</code> or hex values in
              components. Every colour comes from a token below.
            </p>
            <p>
              <strong>2. Pair each background with its foreground.</strong>{" "}
              <code className="rounded bg-muted px-1">bg-primary</code> goes with{" "}
              <code className="rounded bg-muted px-1">text-primary-foreground</code>;{" "}
              <code className="rounded bg-muted px-1">bg-success-soft</code> with{" "}
              <code className="rounded bg-muted px-1">text-success-soft-foreground</code>.
            </p>
            <p>
              <strong>3. Solid tokens for actions, soft tokens for status.</strong> Buttons and dots
              use the solid variant; badges, banners and table cells use the{" "}
              <code className="rounded bg-muted px-1">-soft</code> pair so text stays readable.
            </p>
            <p>
              <strong>4. New colour? Add the token first.</strong> Define it in{" "}
              <code className="rounded bg-muted px-1">src/styles/global.css</code> under both{" "}
              <code className="rounded bg-muted px-1">:root</code> and{" "}
              <code className="rounded bg-muted px-1">.dark</code>, map it in{" "}
              <code className="rounded bg-muted px-1">@theme inline</code>, then use the generated
              utility.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Core palette</CardTitle>
            <CardDescription>
              Deep blue leads, brand green accents, neutral surfaces carry the content.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SwatchGrid items={coreSwatches} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status colours</CardTitle>
            <CardDescription>
              Solid for emphasis, soft for badges and inline banners.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <SwatchGrid items={statusSwatches} />
            <SwatchGrid items={softSwatches} />
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge className="bg-success-soft text-success-soft-foreground hover:bg-success-soft">
                Approved
              </Badge>
              <Badge className="bg-warning-soft text-warning-soft-foreground hover:bg-warning-soft">
                Pending
              </Badge>
              <Badge className="bg-destructive-soft text-destructive-soft-foreground hover:bg-destructive-soft">
                Rejected
              </Badge>
              <Badge className="bg-info-soft text-info-soft-foreground hover:bg-info-soft">
                Info
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Buttons, links & charts</CardTitle>
            <CardDescription>Use shadcn variants rather than one-off class stacks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="destructive">Destructive</Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Text links stay underlined for accessibility:{" "}
              <a className="text-primary underline underline-offset-4" href="/admin/dashboard">
                example link
              </a>
              .
            </p>
            <div>
              <p className="mb-2 text-sm font-medium">Chart series (chart-1 → chart-5)</p>
              <div className="flex gap-2">
                {chartTokens.map((c) => (
                  <div key={c} className={`h-10 flex-1 rounded ${c}`} title={c} />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Violet interaction states</CardTitle>
            <CardDescription>
              Nexus / insight surfaces only. Use these utilities instead of ad-hoc{" "}
              <code>hover:bg-violet/90</code> stacks — they carry matching hover, focus-visible and
              active states in both themes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button className="btn-violet">btn-violet</Button>
              <Button className="btn-violet-soft">btn-violet-soft</Button>
              <a className="link-violet text-sm" href="/nexus">
                link-violet
              </a>
            </div>
            <div className="max-w-xs">
              <a
                href="/portal/nexus"
                className="card-violet-interactive block rounded-xl border border-border/70 bg-card p-4 no-underline"
              >
                <span className="text-sm font-medium text-primary">card-violet-interactive</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  Hover lifts the card and tints the border violet.
                </span>
              </a>
            </div>
            <p className="text-sm text-muted-foreground">
              Tokens: <code>--violet-hover</code>, <code>--violet-active</code>,{" "}
              <code>--violet-soft-hover</code>, <code>--violet-soft-active</code>,{" "}
              <code>--violet-ring</code>.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Before / after: violet action states</CardTitle>
            <CardDescription>
              Each strip shows the same button at rest, on hover and on keyboard focus. Before,
              violet actions had no hover or active feedback and fell back to the generic blue focus
              ring. After, hover and active shift down the violet ramp and the focus ring is tinted
              with <code>--violet-ring</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-2">
            {violetShots.map((shot) => (
              <figure key={shot.src} className="space-y-2">
                <figcaption className="flex items-center gap-2 text-sm font-medium text-primary">
                  <Badge variant={shot.kind === "after" ? "default" : "secondary"}>
                    {shot.kind}
                  </Badge>
                  <span className="text-muted-foreground">{shot.theme} theme</span>
                </figcaption>
                <img
                  src={shot.src}
                  alt={shot.alt}
                  loading="lazy"
                  className="w-full rounded-lg border border-border/70 bg-card"
                />
                <p className="text-xs text-muted-foreground">
                  Rest &middot; hover &middot; focus-visible
                </p>
              </figure>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Usage examples (insight pages only)</CardTitle>
            <CardDescription>
              Violet is reserved for Nexus, the Career Coach and automated insights. Everything else
              stays on the primary deep-blue and green palette.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {violetExamples.map((example) => (
              <div key={example.title} className="space-y-2">
                <p className="text-sm font-medium text-primary">{example.title}</p>
                <p className="text-sm text-muted-foreground">{example.when}</p>
                <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs leading-relaxed">
                  <code>{example.code}</code>
                </pre>
              </div>
            ))}
            <div className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive-soft-foreground">
              <p className="font-medium">Don&apos;t</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>
                  Hand-roll states with <code>hover:bg-violet/90</code> — opacity washes out
                  contrast and skips the active and focus steps.
                </li>
                <li>
                  Use raw hex purples such as <code>#a855f7</code>; use <code>var(--violet)</code>.
                </li>
                <li>
                  Apply violet outside insight surfaces (dashboards, housing, Grow-Link Pay stays on
                  primary).
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Typography & shape</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="font-serif text-2xl">Fraunces — page and section titles (font-serif)</p>
            <p>Plus Jakarta Sans — body, tables, forms (default sans)</p>
            <p className="text-muted-foreground">
              Radius scale: <code className="rounded bg-muted px-1">rounded-md</code> for controls,{" "}
              <code className="rounded bg-muted px-1">rounded-lg</code> /{" "}
              <code className="rounded bg-muted px-1">rounded-xl</code> for cards. Elevation uses{" "}
              <code className="rounded bg-muted px-1">shadow-soft</code>.
            </p>
            <p className="text-muted-foreground">
              The navy wordmark always sits on{" "}
              <code className="rounded bg-muted px-1">bg-logo-surface</code> so it stays visible in
              dark mode.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
