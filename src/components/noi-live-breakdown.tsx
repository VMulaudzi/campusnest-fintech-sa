import { ArrowDownRight, ArrowUpRight, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export type SessionEntry = {
  id: string;
  direction: "income" | "expense";
  category: string;
  amount: number;
  building: string;
};

const money = (n: number) =>
  `R${(Math.round(n * 100) / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function NoiLiveBreakdown({
  baseIncome,
  baseExpense,
  session,
  scopeLabel,
}: {
  baseIncome: number;
  baseExpense: number;
  session: SessionEntry[];
  scopeLabel: string;
}) {
  const addedIncome = session.filter((s) => s.direction === "income").reduce((a, b) => a + b.amount, 0);
  const addedExpense = session.filter((s) => s.direction === "expense").reduce((a, b) => a + b.amount, 0);

  const income = baseIncome + addedIncome;
  const expense = baseExpense + addedExpense;
  const noi = income - expense;
  const baseNoi = baseIncome - baseExpense;
  const deltaNoi = noi - baseNoi;
  const opexRatio = income > 0 ? expense / income : null;

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4" /> Live NOI breakdown
        </CardTitle>
        <CardDescription>
          {scopeLabel} — totals update the moment you submit an entry.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Line label="Income" value={money(income)} delta={addedIncome} tone="income" />
        <Line label="Other & operating expenses" value={money(expense)} delta={addedExpense} tone="expense" />
        <div className="rounded-lg border bg-muted/40 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Net operating income</span>
            <span className="text-lg font-semibold tabular-nums">{money(noi)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
            <span>Operating expense ratio {opexRatio == null ? "—" : `${Math.round(opexRatio * 1000) / 10}%`}</span>
            {deltaNoi !== 0 && (
              <span className={deltaNoi > 0 ? "text-success-ink" : "text-destructive"}>
                {deltaNoi > 0 ? "+" : "−"}
                {money(Math.abs(deltaNoi))} this session
              </span>
            )}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Captured in this session</p>
          {session.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nothing captured yet — submit a form to see it land here.</p>
          ) : (
            <ul className="space-y-2">
              {session.slice(0, 8).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    {s.direction === "income" ? (
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-success-ink" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5 shrink-0 text-destructive" />
                    )}
                    <span className="truncate capitalize">{s.category}</span>
                    <Badge variant="outline" className="shrink-0 text-[10px]">{s.building}</Badge>
                  </span>
                  <span className="shrink-0 tabular-nums">{money(s.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Line({
  label,
  value,
  delta,
  tone,
}: {
  label: string;
  value: string;
  delta: number;
  tone: "income" | "expense";
}) {
  return (
    <div className="flex items-center justify-between border-b pb-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right">
        <span className="block font-medium tabular-nums">{value}</span>
        {delta > 0 && (
          <span className={`text-xs ${tone === "income" ? "text-success-ink" : "text-destructive"}`}>
            +{money(delta)} added
          </span>
        )}
      </span>
    </div>
  );
}
