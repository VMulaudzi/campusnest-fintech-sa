import { Building2 } from "lucide-react";
import { useSignedPhotos } from "@/lib/accommodation-photos";

/** Small cover photo for a residence (first listing photo), with a placeholder when none. */
export function ResidenceThumb({
  photos,
  accommodationId,
  name,
  className = "h-10 w-14",
}: {
  photos?: string[] | null;
  accommodationId: string;
  name: string;
  className?: string;
}) {
  const first = (photos ?? []).filter(Boolean).slice(0, 1);
  const signed = useSignedPhotos(first, accommodationId);
  const url = first[0]?.startsWith("http")
    ? first[0]
    : first[0]
      ? signed.data?.[first[0]]
      : undefined;
  if (!url) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground ${className}`}
        aria-hidden
      >
        <Building2 className="h-4 w-4" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={`${name} photo`}
      loading="lazy"
      className={`shrink-0 rounded-md object-cover ${className}`}
    />
  );
}
