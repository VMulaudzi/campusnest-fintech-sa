import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const MAX_LENGTH = 1200;

export function ProviderBuildingDescription({
  accommodationId,
  name,
  description,
  onSaved,
}: {
  accommodationId: string;
  name: string;
  description: string | null;
  onSaved?: () => void;
}) {
  const [value, setValue] = useState(description ?? "");
  const [saving, setSaving] = useState(false);
  const fieldId = `residence-description-${accommodationId}`;

  useEffect(() => {
    setValue(description ?? "");
  }, [description]);

  const dirty = value.trim() !== (description ?? "").trim();

  const save = async () => {
    setSaving(true);
    try {
      const next = value.trim();
      const { error } = await supabase
        .from("accommodations")
        .update({ description: next.length > 0 ? next : null })
        .eq("id", accommodationId);
      if (error) throw error;
      toast.success("Description saved.");
      onSaved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the description.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={fieldId}>Property description</Label>
      <Textarea
        id={fieldId}
        value={value}
        maxLength={MAX_LENGTH}
        rows={4}
        placeholder={`Tell students about ${name} — the rooms, the vibe, what's nearby and what's included.`}
        onChange={(e) => setValue(e.target.value)}
        aria-describedby={`${fieldId}-help`}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${fieldId}-help`} className="text-xs text-muted-foreground">
          Shown under the photos on your public listing. {value.length}/{MAX_LENGTH} characters.
        </p>
        <Button type="button" size="sm" onClick={() => void save()} disabled={!dirty || saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save description
        </Button>
      </div>
    </div>
  );
}
