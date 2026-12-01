import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

const contactSearchSchema = z.object({
  audience: z.enum(["institution", "funder"]).optional().catch(undefined),
});

export const Route = createFileRoute("/contact")({
  validateSearch: contactSearchSchema,
  head: () => ({
    meta: [
      { title: "Contact & demo — Grow-Link" },
      { name: "description", content: "Get in touch with Grow-Link. Book a demo or ask about onboarding your accommodation portfolio." },
      { property: "og:title", content: "Contact Grow-Link" },
      { property: "og:description", content: "Book a demo or reach the Grow-Link team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Contact,
});

function Contact() {
  const search = Route.useSearch();
  const [loading, setLoading] = useState(false);
  const [audience, setAudience] = useState(search.audience ?? "institution");

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    const { error } = await supabase.from("contact_requests").insert({
      name: String(fd.get("name") ?? ""),
      email: String(fd.get("email") ?? ""),
      organization: String(fd.get("organization") ?? ""),
      role: String(fd.get("role") ?? ""),
      message: String(fd.get("message") ?? ""),
    });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success("Your demo request has been sent. We'll be in touch shortly.");
    e.currentTarget.reset();
  };

  return (
    <SiteLayout>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6">
          <p className="text-xs uppercase tracking-wider text-primary-foreground/70">Contact</p>
          <h1 className="mt-3 font-serif text-4xl font-semibold sm:text-5xl">Request a Grow-Link demo.</h1>
          <p className="mt-4 max-w-2xl text-primary-foreground/80">
            Institutions and funders can see how Grow-Link connects student living, funding,
            approvals and reporting in one guided session.
          </p>
        </div>
      </section>
      <section className="mx-auto grid max-w-5xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[1.4fr_1fr]">
        <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><Label htmlFor="name">Name</Label><Input id="name" name="name" required aria-required="true" autoComplete="name" /></div>
            <div><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required aria-required="true" autoComplete="email" /></div>
            <div><Label htmlFor="organization">Organisation</Label><Input id="organization" name="organization" required aria-required="true" /></div>
            <div>
              <Label htmlFor="audience">I represent</Label>
              <Select value={audience} onValueChange={(value) => setAudience(value as "institution" | "funder")}>
                <SelectTrigger id="audience"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="institution">University or institution</SelectItem>
                  <SelectItem value="funder">Funder or bursary programme</SelectItem>
                </SelectContent>
              </Select>
              <input type="hidden" name="role" value={audience === "institution" ? "University or institution" : "Funder or bursary programme"} />
            </div>
          </div>
          <div><Label htmlFor="message">What would you like to cover?</Label><Textarea id="message" name="message" rows={5} placeholder="Tell us about your students, campuses, funding programme or current process." /></div>
          <Button type="submit" disabled={loading} className="w-full sm:w-auto">
            {loading ? "Sending…" : "Request demo"}
          </Button>
        </form>
        <div className="space-y-4 text-sm text-muted-foreground">
          <div><p className="font-semibold text-foreground">Email</p><p>hello@grow-link.co.za</p></div>
          <div><p className="font-semibold text-foreground">Head office</p><p>Johannesburg, South Africa</p></div>
          <div><p className="font-semibold text-foreground">Support hours</p><p>Mon–Fri · 08:00–17:00 SAST</p></div>
        </div>
      </section>
    </SiteLayout>
  );
}
