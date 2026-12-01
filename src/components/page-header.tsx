import type { ReactNode } from "react";
import { useId } from "react";
import { GrowLinkMark } from "@/components/grow-link-mark";

export function PageHeader({
  title, description, actions,
}: { title: string; description?: string; actions?: ReactNode; hideBack?: boolean }) {
  const titleId = useId();
  const descId = `${titleId}-desc`;

  return (
    <header className="mb-6" aria-labelledby={titleId}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <GrowLinkMark size="md" showTagline className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <h1
              id={titleId}
              {...(description ? { "aria-describedby": descId } : {})}
              className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl"
            >
              {title}
            </h1>
            {description && (
              <p id={descId} className="mt-1 text-sm text-muted-foreground break-words">{description}</p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap gap-2" role="group" aria-label={`${title} actions`}>
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
