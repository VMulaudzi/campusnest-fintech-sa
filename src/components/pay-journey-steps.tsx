import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, Landmark, ClipboardCheck, Banknote, FileText } from "lucide-react";

const STEPS = [
  {
    to: "/admin/escrow-accounts",
    label: "Escrow accounts",
    icon: Landmark,
    text: "Set up the funder account, assign an agent and get it approved before money is held.",
  },
  {
    to: "/admin/pay-batches",
    label: "Batches",
    icon: ClipboardCheck,
    text: "Open the month, upload the allowance lines, validate them and get a second approver.",
  },
  {
    to: "/admin/pay-payments",
    label: "Releases",
    icon: Banknote,
    text: "Verify bank details, reserve the money against escrow and release it to the student.",
  },
  {
    to: "/admin/pay-statements",
    label: "Statements",
    icon: FileText,
    text: "See gross, fee, net and settlement status per payment, with the full audit history.",
  },
  {
    to: "/admin/pay-bank-partner",
    label: "Banking partner",
    icon: Landmark,
    text: "Connect the bank that settles payouts. Until then every release is recorded but simulated.",
  },
] as const;

export function PayJourneySteps() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Walk a month end to end</CardTitle>
          <Badge variant="outline">
            Bank transfers simulated until a banking partner is connected
          </Badge>
        </div>
        <CardDescription>
          Follow these five steps in order — each one opens the page you need.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map((s, i) => (
          <Link
            key={s.to}
            to={s.to}
            className="group flex h-full flex-col gap-2 rounded-lg border p-4 transition-colors hover:border-primary hover:bg-accent/40"
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <s.icon className="h-4 w-4 text-muted-foreground" />
              {s.label}
              <ArrowRight className="ml-auto h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
            <p className="text-xs text-muted-foreground">{s.text}</p>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
