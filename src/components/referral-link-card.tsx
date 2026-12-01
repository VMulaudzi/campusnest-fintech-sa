import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ensureResellerCode } from "@/lib/reseller.functions";
import {
  BRAND_DOMAIN,
  REFERRAL_BASE_KEY,
  REFERRAL_TARGETS,
  buildReferralUrl,
  isLovableDomain,
  normaliseBase,
} from "@/lib/referral";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Copy, Link2, Mail, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";

type Props = {
  code: string | null;
  resellerName?: string | null;
  onCodeCreated?: (code: string) => void;
};

export function ReferralLinkCard({ code, resellerName, onCodeCreated }: Props) {
  const [base, setBase] = useState(BRAND_DOMAIN);
  const [target, setTarget] = useState(REFERRAL_TARGETS[0]!.value);
  const generate = useServerFn(ensureResellerCode);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REFERRAL_BASE_KEY);
      if (saved) setBase(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const mint = useMutation({
    mutationFn: async () => generate({ data: undefined }),
    onSuccess: (res) => {
      onCodeCreated?.(res.code);
      toast.success(res.created ? `Your referral code is ${res.code}` : "Referral code loaded.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cleanBase = normaliseBase(base);
  const url = useMemo(
    () => (code ? buildReferralUrl({ base: cleanBase, code, target }) : ""),
    [cleanBase, code, target],
  );

  const saveBase = (value: string) => {
    setBase(value);
    try {
      localStorage.setItem(REFERRAL_BASE_KEY, value);
    } catch {
      /* ignore */
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Referral link copied.");
    } catch {
      toast.error("Copy failed — select the link and copy it manually.");
    }
  };

  const shareText = `Hi, list your student residence on Grow-Link — accreditation, student intake, invoicing and maintenance in one place. Use my link: ${url}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-serif text-xl">
          <Link2 className="h-4 w-4" /> Your referral link
        </CardTitle>
        <CardDescription>
          Share this Grow-Link branded link. Anyone who signs up through it is tagged with your
          referral code, so the residence and its placements are credited to you.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!code ? (
          <div className="rounded-lg border border-dashed p-4 text-sm">
            <p className="text-muted-foreground">
              You don't have a referral code yet. Generate one to start sharing your link.
            </p>
            <Button className="mt-3" onClick={() => mint.mutate()} disabled={mint.isPending}>
              {mint.isPending ? "Generating…" : "Generate my referral code"}
            </Button>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ref-base">Link domain</Label>
                <Input
                  id="ref-base"
                  value={base}
                  onChange={(e) => saveBase(e.target.value)}
                  placeholder="grow-link.co.za"
                />
                <p className="text-xs text-muted-foreground">
                  Use your Grow-Link domain — never a preview address.
                </p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ref-target">Where the link opens</Label>
                <Select value={target} onValueChange={setTarget}>
                  <SelectTrigger id="ref-target">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REFERRAL_TARGETS.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {REFERRAL_TARGETS.find((t) => t.value === target)?.description}
                </p>
              </div>
            </div>

            {isLovableDomain(cleanBase) ? (
              <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-foreground">
                That domain is a preview address. Switch it to your Grow-Link domain before sharing.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="font-mono">
                {code}
              </Badge>
              {resellerName ? (
                <span className="text-xs text-muted-foreground">tied to {resellerName}</span>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input readOnly value={url} className="font-mono text-xs" aria-label="Referral link" />
              <Button onClick={copy} className="shrink-0">
                <Copy className="mr-2 h-4 w-4" /> Copy link
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="mr-2 h-4 w-4" /> Share on WhatsApp
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a
                  href={`mailto:?subject=${encodeURIComponent("List your residence on Grow-Link")}&body=${encodeURIComponent(shareText)}`}
                >
                  <Mail className="mr-2 h-4 w-4" /> Share by email
                </a>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => mint.mutate()}
                disabled={mint.isPending}
              >
                <RefreshCw className="mr-2 h-4 w-4" /> Refresh code
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
