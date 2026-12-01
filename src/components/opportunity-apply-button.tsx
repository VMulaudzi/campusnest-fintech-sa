import { ExternalLink, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isSpecificListingUrl, linkSiteName } from "@/lib/opportunity-links";

/**
 * Apply button for a Nexus listing. Opens the listing's own page; when only a
 * general website link is known, says so plainly instead of pretending to be Apply.
 */
export function OpportunityApplyButton({
  url,
  title,
  size = "sm",
  className,
}: {
  url: string | null | undefined;
  title: string;
  size?: "sm" | "default" | "lg";
  className?: string;
}) {
  if (!url) return null;
  if (isSpecificListingUrl(url)) {
    return (
      <Button asChild size={size} className={className}>
        <a href={url} target="_blank" rel="noopener noreferrer">
          Apply <ExternalLink className="ml-1 h-3.5 w-3.5" />
        </a>
      </Button>
    );
  }
  return (
    <Button asChild size={size} variant="outline" className={className}>
      <a href={url} target="_blank" rel="noopener noreferrer" title={`Search for "${title}" on ${linkSiteName(url)}`}>
        <Search className="mr-1 h-3.5 w-3.5" /> Find it on {linkSiteName(url)}
      </a>
    </Button>
  );
}
