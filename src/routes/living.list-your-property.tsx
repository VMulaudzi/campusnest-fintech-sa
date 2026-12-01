import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getStoredReferralCode } from "@/lib/referral";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AddInstitutionInline } from "@/components/institution-picker";
import { Label } from "@/components/ui/label";

import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/living/list-your-property")({
  head: () => ({
    meta: [
      { title: "List your student property — Grow-Link Student Living" },
      { name: "description", content: "Apply to have your student residence managed by Grow-Link: accreditation, intake and exit verification, rent invoicing and maintenance." },
      { property: "og:title", content: "List your property — Grow-Link Student Living" },
      { property: "og:description", content: "Hand over the admin. Grow-Link manages accreditation, intake, exits, invoicing and maintenance for your student residence." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ListPropertyPage,
});

const ROOM_TYPES = ["single", "sharing_double", "sharing_triple", "ensuite"];
const AMENITIES = ["Wi-Fi", "Backup power", "Study areas", "24/7 security", "Daily meals", "Transport service", "Laundry"];

function ListPropertyPage() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [roomTypes, setRoomTypes] = useState<string[]>([]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [universityName, setUniversityName] = useState("");
  const [referralCode, setReferralCode] = useState<string | null>(null);

  useEffect(() => {
    setReferralCode(getStoredReferralCode());
  }, []);


  const unis = useQuery({
    queryKey: ["public-universities"],
    queryFn: async () => {
      const { data } = await supabase.from("universities").select("id, name").order("name");
      return data ?? [];
    },
  });

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    const { data: userRes } = await supabase.auth.getUser();
    const uni = (unis.data ?? []).find((u) => u.name === String(fd.get("university") ?? ""));
    // Blank optional fields go in as NULL, not "": the table's submission rules
    // reject empty-but-present contact details.
    const text = (key: string) => {
      const value = String(fd.get(key) ?? "").trim();
      return value.length ? value : null;
    };
    const { error } = await supabase.from("provider_applications").insert({
      user_id: userRes.user?.id ?? null,
      company_name: String(fd.get("company_name") ?? "").trim(),
      contact_person: text("contact_person"),
      contact_email: String(fd.get("contact_email") ?? "").trim().toLowerCase(),
      contact_phone: text("contact_phone"),
      property_name: String(fd.get("property_name") ?? "").trim(),
      address: text("address"),
      city: text("city"),
      province: text("province"),
      university_id: uni?.id ?? null,
      campus_id: null,
      distance_from_campus_km: fd.get("distance") ? Number(fd.get("distance")) : null,
      total_rooms: fd.get("total_rooms") ? Number(fd.get("total_rooms")) : null,
      room_types: roomTypes,
      monthly_rate_min: fd.get("rate_min") ? Number(fd.get("rate_min")) : null,
      monthly_rate_max: fd.get("rate_max") ? Number(fd.get("rate_max")) : null,
      amenities,
      notes: [String(fd.get("notes") ?? "").trim(), referralCode ? `Referral code: ${referralCode}` : ""]
        .filter(Boolean)
        .join("\n\n"),
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setDone(true);
  };

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success-ink" />
        <h1 className="mt-4 font-serif text-3xl font-semibold text-primary">Application received</h1>
        <p className="mt-3 text-muted-foreground">
          Our accommodation team will review your property and come back to you with an accreditation
          readiness check. On approval you'll receive a quotation by email — management only starts
          once you accept it.
        </p>
        <Button asChild className="mt-8"><Link to="/living">Back to Student Living</Link></Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-success-ink">Grow-Link Student Living</p>
      <h1 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">List your property</h1>
      <p className="mt-3 text-muted-foreground">
        Tell us about your residence. Once approved we onboard it as a managed accommodation —
        accreditation, intake and exit verification, rent invoicing and maintenance. A quotation is
        emailed to you on approval and management is only activated once you accept it.
      </p>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="font-serif text-xl">Provider application</CardTitle>
          <CardDescription>All fields help us assess accreditation readiness faster.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="company_name">Company / owner name</Label>
                <Input id="company_name" name="company_name" required />
              </div>
              <div>
                <Label htmlFor="property_name">Property name</Label>
                <Input id="property_name" name="property_name" required />
              </div>
              <div>
                <Label htmlFor="contact_person">Contact person</Label>
                <Input id="contact_person" name="contact_person" required />
              </div>
              <div>
                <Label htmlFor="contact_email">Email</Label>
                <Input id="contact_email" name="contact_email" type="email" required />
              </div>
              <div>
                <Label htmlFor="contact_phone">Phone</Label>
                <Input id="contact_phone" name="contact_phone" />
              </div>
              <div>
                <Label htmlFor="university">Nearest university</Label>
                <Input
                  id="university"
                  name="university"
                  list="uni-list-provider"
                  value={universityName}
                  onChange={(e) => setUniversityName(e.target.value)}
                />
                <datalist id="uni-list-provider">
                  {(unis.data ?? []).map((u) => <option key={u.id} value={u.name} />)}
                </datalist>
                <AddInstitutionInline
                  label="Institution not listed?"
                  onCreated={async (_id, name) => {
                    await unis.refetch();
                    setUniversityName(name);
                  }}
                />
              </div>

            </div>

            <div>
              <Label htmlFor="address">Street address</Label>
              <Textarea id="address" name="address" rows={2} />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="city">City</Label>
                <Input id="city" name="city" />
              </div>
              <div>
                <Label htmlFor="province">Province</Label>
                <Input id="province" name="province" />
              </div>
              <div>
                <Label htmlFor="distance">Distance to campus (km)</Label>
                <Input id="distance" name="distance" type="number" step="0.1" min="0" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="total_rooms">Total rooms</Label>
                <Input id="total_rooms" name="total_rooms" type="number" min="0" />
              </div>
              <div>
                <Label htmlFor="rate_min">Rate from (R/month)</Label>
                <Input id="rate_min" name="rate_min" type="number" min="0" />
              </div>
              <div>
                <Label htmlFor="rate_max">Rate to (R/month)</Label>
                <Input id="rate_max" name="rate_max" type="number" min="0" />
              </div>
            </div>

            <div>
              <Label>Room types offered</Label>
              <div className="mt-2 flex flex-wrap gap-4">
                {ROOM_TYPES.map((t) => (
                  <label key={t} className="flex items-center gap-2 text-sm capitalize">
                    <Checkbox checked={roomTypes.includes(t)} onCheckedChange={() => toggle(roomTypes, setRoomTypes, t)} />
                    {t.replace(/_/g, " ")}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <Label>Amenities</Label>
              <div className="mt-2 flex flex-wrap gap-4">
                {AMENITIES.map((a) => (
                  <label key={a} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={amenities.includes(a)} onCheckedChange={() => toggle(amenities, setAmenities, a)} />
                    {a}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <Label htmlFor="notes">Anything else we should know?</Label>
              <Textarea id="notes" name="notes" rows={3} />
            </div>

            <Button type="submit" disabled={busy} className="bg-success text-success-foreground hover:bg-success">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Submit application
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
