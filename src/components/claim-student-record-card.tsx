import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { IdCard } from "lucide-react";
import { toast } from "sonner";

/**
 * Students imported by an institution must explicitly claim their record with
 * their student / ID number. We no longer link records by email address alone.
 */
export function ClaimStudentRecordCard() {
  const qc = useQueryClient();
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  const linked = useQuery({
    queryKey: ["my-student-record-linked"],
    queryFn: async () => {
      const { data } = await supabase.rpc("current_student_id" as never);
      return (data as string | null) ?? null;
    },
  });

  const enabled = useQuery({
    queryKey: ["student-self-link-enabled-public"],
    queryFn: async () => {
      const { data } = await supabase.rpc("student_self_link_enabled");
      return Boolean(data);
    },
  });

  if (linked.isLoading || linked.data || !enabled.data) return null;

  const claim = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("claim_student_record" as never, {
        _reference: reference,
      } as never);
      if (error) throw error;
      toast.success("Student record linked to your account");
      setReference("");
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not link your student record");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <IdCard className="h-4 w-4" /> Link your student record
        </CardTitle>
        <CardDescription>
          Enter your student number (or ID number) to connect your account to the record your
          institution loaded. We match it against your confirmed email address.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Student number or ID number"
          aria-label="Student number or ID number"
          className="sm:max-w-xs"
        />
        <Button onClick={claim} disabled={busy || !reference.trim()}>
          {busy ? "Linking…" : "Link my record"}
        </Button>
      </CardContent>
    </Card>
  );
}
