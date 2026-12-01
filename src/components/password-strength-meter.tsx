import { useId } from "react";
import { Check, X } from "lucide-react";
import { assessPassword } from "@/lib/password-policy";
import { cn } from "@/lib/utils";

/**
 * Live strength meter and rule checklist. Purely presentational — the caller
 * owns the input value and decides whether to block submission.
 */
export function PasswordStrengthMeter({
  password,
  context = [],
  className,
}: {
  password: string;
  context?: string[];
  className?: string;
}) {
  const id = useId();
  const { checks, score, label } = assessPassword(password, context);
  const shown = password.length > 0;

  const barTone =
    score >= 4 ? "bg-primary" : score === 3 ? "bg-accent" : score === 2 ? "bg-warning" : "bg-destructive";

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={4}
          aria-valuenow={score}
          aria-labelledby={`${id}-label`}
        >
          <div
            className={cn("h-full rounded-full transition-all", shown ? barTone : "bg-transparent")}
            style={{ width: `${(score / 4) * 100}%` }}
          />
        </div>
        <span id={`${id}-label`} className="w-24 text-right text-xs text-muted-foreground">
          {shown ? label : "Password strength"}
        </span>
      </div>
      <ul className="space-y-1" aria-live="polite">
        {checks.map((c) => (
          <li
            key={c.label}
            className={cn(
              "flex items-center gap-1.5 text-xs",
              c.met ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {c.met ? (
              <Check className="h-3.5 w-3.5 text-primary" aria-hidden />
            ) : (
              <X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            )}
            <span>
              <span className="sr-only">{c.met ? "Met: " : "Still needed: "}</span>
              {c.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
