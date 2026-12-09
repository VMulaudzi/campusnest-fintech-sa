import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { CircleCheck, Wrench } from "lucide-react";
import { registerServiceProvider } from "@/lib/provider-registration.functions";

export const Route = createFileRoute("/providers/register")({
  head: () => ({
    meta: [
      { title: "Register as a service provider — Grow-Link" },
      {
        name: "description",
        content:
          "Plumbers, electricians, cleaners and contractors: register with Grow-Link to receive maintenance jobs from student residences across South Africa.",
      },
      { property: "og:title", content: "Register as a service provider — Grow-Link" },
      {
        property: "og:description",
        content:
          "Join the Grow-Link contractor directory and get maintenance work from student residences.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const [startedAt] = useState(() => Date.now());
  const [reference, setReference] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = useServerFn(registerServiceProvider);

  const mutation = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const f = new FormData(form);
      const get = (k: string) => String(f.get(k) ?? "");
      return submit({
        data: {
          name: get("name"),
          trade: get("trade"),
          contactPerson: get("contactPerson"),
          email: get("email"),
          phone: get("phone"),
          serviceAreas: get("serviceAreas"),
          about: get("about"),
          hourlyRate: get("hourlyRate"),
          password: get("password"),
          website: get("website"),
          startedAt,
        },
      });
    },
    onSuccess: (res) => {
      setReference(res.reference);
      setDone(true);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl px-4 py-12">
      <div className="gl-provider-register-grid">
        <aside className="gl-provider-register-photo">
          <img
            src="https://images.unsplash.com/photo-1621905252507-b35492cc74b4?q=85&w=1200&auto=format&fit=crop"
            alt="Professional tradesperson working on a building"
          />
          <div>
            <p>[ SERVICE PROVIDER NETWORK ]</p>
            <h1>Get trusted work.<br />Build your business.</h1>
          </div>
        </aside>
        <div>
      <div className="mb-6 flex items-center gap-3">
        <Wrench className="h-6 w-6 text-primary" />
        <h1 className="font-serif text-3xl font-semibold">Register as a service provider</h1>
      </div>
      <p className="mb-8 text-muted-foreground">
        Tell us about your business and choose a password. You get your own Grow-Link login where
        you upload your documents for verification. Once approved, landlords can find you in the
        directory and add you as a preferred provider.
      </p>

      {done ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CircleCheck className="h-5 w-5 text-primary" /> Registration received
            </CardTitle>
            <CardDescription>
              {reference ? `Your reference is ${reference}. ` : ""}Your account is ready — sign in
              with your email and password to upload your documents. We review new providers within
              two working days and email you once your listing is live.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/auth">Sign in to your account</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/providers/portal">Go to my Contractor Portal</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Your details</CardTitle>
            <CardDescription>All fields marked with * are required.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                mutation.mutate(e.currentTarget);
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="name">Company name *</Label>
                <Input id="name" name="name" required maxLength={160} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="trade">Trade *</Label>
                <Input
                  id="trade"
                  name="trade"
                  required
                  placeholder="Plumbing, Electrical, Cleaning…"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="contactPerson">Contact person</Label>
                  <Input id="contactPerson" name="contactPerson" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="phone">Contact number *</Label>
                  <Input id="phone" name="phone" required inputMode="tel" />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="email">Email *</Label>
                  <Input id="email" name="email" type="email" required />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="hourlyRate">Hourly rate (ZAR)</Label>
                  <Input id="hourlyRate" name="hourlyRate" inputMode="decimal" />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="password">Choose a password *</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <p className="text-xs text-muted-foreground">
                  At least 8 characters. You'll use your email and this password to sign in and
                  upload your documents.
                </p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="serviceAreas">Areas you cover</Label>
                <Input
                  id="serviceAreas"
                  name="serviceAreas"
                  placeholder="Polokwane, Mankweng, Seshego"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="about">About your business</Label>
                <Textarea id="about" name="about" rows={4} />
              </div>
              {/* Honeypot — hidden from people, filled in by bots. */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input id="website" name="website" tabIndex={-1} autoComplete="off" />
              </div>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Sending…" : "Submit registration"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
        </div>
      </div>
    </main>
  );
}
