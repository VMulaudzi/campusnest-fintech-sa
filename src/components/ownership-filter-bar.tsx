import { Building2, Landmark, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OWNERSHIP_FILTERS, ownershipCounts, type OwnershipFilter } from "@/lib/accommodation-ownership";

const ICONS = { all: Layers, private: Building2, university: Landmark } as const;

/** One switch for every Student Housing tab: all residences, private accommodation or university-owned. */
export function OwnershipFilterBar({ value, onChange, rows }: { value: OwnershipFilter; onChange: (v: OwnershipFilter) => void; rows: { ownership?: string | null }[] }) {
  const counts = ownershipCounts(rows);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2 shadow-soft print:hidden" role="group" aria-label="Show residences">
      <span className="px-2 text-xs font-medium text-muted-foreground">Show</span>
      {OWNERSHIP_FILTERS.map((f) => {
        const Icon = ICONS[f.value];
        return (
          <Button key={f.value} size="sm" variant={value === f.value ? "default" : "ghost"} aria-pressed={value === f.value} onClick={() => onChange(f.value)}>
            <Icon className="mr-1.5 h-4 w-4" aria-hidden />
            {f.label}
            <span className="ml-1.5 rounded-full bg-background/20 px-1.5 text-[11px]">{counts[f.value]}</span>
          </Button>
        );
      })}
    </div>
  );
}
