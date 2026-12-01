import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDateTimeSA } from "@/lib/dates";

export type ContractorReview = {
  id: string;
  request_id: string;
  provider_id: string | null;
  rating: number;
  comment: string | null;
  reviewer_label: string | null;
  created_at: string;
};

// The table is new; cast until generated types catch up.
const reviews = () => (supabase as unknown as { from: (t: string) => any }).from("contractor_reviews");

export function useContractorReviews(providerId?: string | null) {
  return useQuery({
    queryKey: ["contractor-reviews", providerId ?? "all"],
    queryFn: async (): Promise<ContractorReview[]> => {
      let q = reviews()
        .select("id, request_id, provider_id, rating, comment, reviewer_label, created_at")
        .order("created_at", { ascending: false });
      if (providerId) q = q.eq("provider_id", providerId);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return (data ?? []) as ContractorReview[];
    },
  });
}

export function summarise(list: ContractorReview[]) {
  if (!list.length) return null;
  const avg = list.reduce((s, r) => s + r.rating, 0) / list.length;
  return { avg: Math.round(avg * 10) / 10, count: list.length };
}

export function Stars({ value, className = "h-3.5 w-3.5" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${className} ${n <= Math.round(value) ? "fill-warning text-warning" : "text-muted-foreground"}`}
          aria-hidden
        />
      ))}
    </span>
  );
}

/** Landlord-side: rate the contractor on a paid job (one review per job, editable). */
export function RateContractorButton({
  requestId,
  status,
  hasContractor,
  contractorName,
}: {
  requestId: string;
  status: string;
  hasContractor: boolean;
  contractorName?: string | null;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const existingQ = useQuery({
    queryKey: ["contractor-review-job", requestId],
    enabled: open,
    queryFn: async () => {
      const { data } = await reviews().select("id, rating, comment, reviewer_label").eq("request_id", requestId).maybeSingle();
      return data as { id: string; rating: number; comment: string | null; reviewer_label: string | null } | null;
    },
  });
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [labelText, setLabelText] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (existingQ.data && loadedFor !== existingQ.data.id) {
    setLoadedFor(existingQ.data.id);
    setRating(existingQ.data.rating);
    setComment(existingQ.data.comment ?? "");
    setLabelText(existingQ.data.reviewer_label ?? "");
  }

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        request_id: requestId,
        rating,
        comment: comment.trim().slice(0, 1000) || null,
        reviewer_label: labelText.trim().slice(0, 80) || null,
      };
      const { error } = existingQ.data
        ? await reviews().update(payload).eq("id", existingQ.data.id)
        : await reviews().insert(payload);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Thanks — your review is saved and visible to other landlords");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["contractor-reviews"] });
      void qc.invalidateQueries({ queryKey: ["contractor-review-job", requestId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (status !== "paid" || !hasContractor) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" title="Rate contractor">
          <Star className="mr-1 h-3.5 w-3.5" aria-hidden /> Rate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rate {contractorName ?? "the contractor"}</DialogTitle>
          <DialogDescription>
            Your review is shown to other landlords on Grow-Link and to the contractor.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Score</Label>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Button
                  key={n}
                  type="button"
                  size="icon"
                  variant={n <= rating ? "default" : "outline"}
                  aria-label={`${n} out of 5`}
                  onClick={() => setRating(n)}
                >
                  <Star className="h-4 w-4" aria-hidden />
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`cr-${requestId}`}>Review</Label>
            <Textarea
              id={`cr-${requestId}`}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Quality of work, on time, fair price?"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`crl-${requestId}`}>Show my name as (optional)</Label>
            <Input
              id={`crl-${requestId}`}
              value={labelText}
              maxLength={80}
              onChange={(e) => setLabelText(e.target.value)}
              placeholder="e.g. Tar Capital"
            />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : existingQ.data ? "Update review" : "Save review"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** List of reviews for one contractor. */
export function ContractorReviewList({ list }: { list: ContractorReview[] }) {
  if (!list.length) return <p className="text-sm text-muted-foreground">No reviews yet.</p>;
  return (
    <ul className="space-y-3">
      {list.map((r) => (
        <li key={r.id} className="rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Stars value={r.rating} />
            <span className="text-xs text-muted-foreground">
              {r.reviewer_label ?? "A landlord"} · {formatDateTimeSA(r.created_at)}
            </span>
          </div>
          {r.comment ? <p className="mt-1 text-sm">{r.comment}</p> : null}
        </li>
      ))}
    </ul>
  );
}

/** Small "★ 4.5 (3)" summary that opens the full review list. */
export function ContractorRatingBadge({ name, list }: { name: string; list: ContractorReview[] }) {
  const s = summarise(list);
  if (!s) return <span className="text-xs text-muted-foreground">No reviews</span>;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline">
          <Stars value={s.avg} /> {s.avg} ({s.count})
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reviews for {name}</DialogTitle>
          <DialogDescription>Left by landlords after paid jobs.</DialogDescription>
        </DialogHeader>
        <ContractorReviewList list={list} />
      </DialogContent>
    </Dialog>
  );
}
