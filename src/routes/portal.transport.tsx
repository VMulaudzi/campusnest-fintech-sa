import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Bus } from "lucide-react";

export const Route = createFileRoute("/portal/transport")({
  head: () => ({
    meta: [
      { title: "Bus schedule — Grow-Link student portal" },
      { name: "description", content: "Bus times from your residence to campus and back." },
      { property: "og:title", content: "Bus schedule — Grow-Link student portal" },
      { property: "og:description", content: "Bus times from your residence to campus and back." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TransportPortal,
});

function TransportPortal() {
  const q = useQuery({
    queryKey: ["my-transport"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("transport_schedules")
        .select("*, accommodations(name)").eq("active", true).order("departure_time");
      if (error) throw error;
      return data as any[];
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bus className="h-5 w-5" /> Bus schedule</CardTitle>
        <CardDescription>All daily trips set by your residence manager, to campus and back. You'll get a notification whenever they change.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {q.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!q.isLoading && (q.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Your residence hasn't published bus times yet.</p>}
        {(["to_campus", "from_campus"] as const).map((dir) => {
          const rows = (q.data ?? []).filter((r) => r.direction === dir);
          if (rows.length === 0) return null;
          return (
            <div key={dir}>
              <h2 className="mb-1 text-sm font-semibold">{dir === "to_campus" ? "To campus" : "Back to residence"}</h2>
              <div className="divide-y rounded-md border">
                {rows.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                    <span className="text-lg font-semibold">{String(r.departure_time).slice(0, 5)}</span>
                    <span className="font-medium">{r.title}</span>
                    <span className="text-muted-foreground">
                      {(r.days ?? []).join(", ")}{r.pickup_point ? ` · from ${r.pickup_point}` : ""}{r.destination ? ` → ${r.destination}` : ""}
                    </span>
                    {r.notes && <span className="w-full text-xs text-muted-foreground">{r.notes}</span>}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
