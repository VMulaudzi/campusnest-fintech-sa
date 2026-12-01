import { cn } from "@/lib/utils";
import { BRAND_LOGO_URL } from "@/lib/brand";

const GROW_LINK_MARK_URL = BRAND_LOGO_URL;

type GrowLinkMarkProps = {
  className?: string;
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
};

const sizes = {
  sm: "h-7 aspect-[362/641] text-sm",
  md: "h-9 aspect-[362/641] text-base",
  lg: "h-12 aspect-[362/641] text-xl",
};

export function GrowLinkMark({ className, size = "md", showTagline = false }: GrowLinkMarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className={cn("grow-link-mark", sizes[size])} aria-hidden="true">
        <img src={GROW_LINK_MARK_URL} alt="" className="block h-full w-full object-contain object-center" />
      </span>
      {showTagline && (
        <span className="hidden text-xs font-semibold uppercase tracking-wider text-primary sm:inline">
          One campus. Connected.
        </span>
      )}
    </span>
  );
}