import { cn } from "@/lib/utils";
import { pillarVars, type PillarKey } from "@/config/ecosystem";

export type { PillarKey };


type BrandLockupProps = {
  /** Sub-brand word, e.g. "Student Living". */
  sub: string;
  /** Small descriptor under the lockup. */
  tagline?: string;
  pillar: PillarKey;
  size?: "sm" | "md";
  className?: string;
  /** Overrides the generated accessible name (alt text) for the lockup. */
  label?: string;
};


/**
 * Text-based reproduction of the Grow-Link sub-brand lockup:
 * green swoosh, GROW-LINK wordmark, ruled sub-brand name and tagline.
 */
export function BrandLockup({ sub, tagline, pillar, size = "md", className, label }: BrandLockupProps) {
  const wordmark = size === "sm" ? "text-base sm:text-lg lg:text-xl" : "text-xl sm:text-2xl lg:text-3xl";
  const subText = size === "sm" ? "text-[0.68rem] sm:text-[0.7rem] lg:text-xs" : "text-sm lg:text-base";

  // The lockup is a typographic logo: expose it as a single image-like node with
  // one accessible name instead of letting AT read the styled fragments apart.
  const accessibleName = label ?? [`Grow-Link ${sub}`, tagline].filter(Boolean).join(" — ");

  return (
    <div
      role="img"
      aria-label={accessibleName}
      style={pillarVars(pillar)}
      className={cn("flex w-full min-w-0 flex-col items-center text-center", className)}
    >
      <span
        aria-hidden="true"
        className={cn(
          "mb-2 block shrink-0 origin-left -skew-y-6 rounded-[2px] bg-accent",
          size === "sm" ? "h-1.5 w-8 sm:w-10" : "h-1.5 w-11 sm:h-2 sm:w-14",
        )}
      />
      <p
        aria-hidden="true"
        className={cn(
          "max-w-full font-serif font-bold uppercase leading-none tracking-tight text-primary",
          wordmark,
        )}
      >
        Grow-Link
      </p>
      <div aria-hidden="true" className="mt-2 flex w-full min-w-0 items-center justify-center gap-2">

        <span className="h-px min-w-3 flex-1 max-w-10 bg-pillar" aria-hidden="true" />
        <span
          className={cn(
            "min-w-0 font-semibold uppercase tracking-[0.14em] sm:tracking-[0.22em]",
            subText,
            "text-pillar-ink",
          )}
        >
          {sub}
        </span>
        <span className="h-px min-w-3 flex-1 max-w-10 bg-pillar" aria-hidden="true" />
      </div>
      {tagline && (
        <p className="mt-2 text-balance text-[0.65rem] uppercase leading-relaxed tracking-[0.1em] text-muted-foreground sm:tracking-[0.14em] lg:text-xs">
          {tagline}
        </p>
      )}
    </div>
  );
}

