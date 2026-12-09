import { useState } from "react";
import { CalendarClock, MessageSquare, Wrench, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProviderMaintenanceRequestDialog } from "@/components/provider-maintenance-request-dialog";

/** Format a local date + time into the compact UTC stamp Google Calendar expects. */
function calStamp(d: Date) {
  return `${d.toISOString().replace(/[-:]/g, "").split(".")[0]}Z`;
}

function ScheduleCallDialog({ buildings }: { buildings: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [buildingId, setBuildingId] = useState(buildings[0]?.id ?? "");
  const [title, setTitle] = useState("Residence catch-up call");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [minutes, setMinutes] = useState("30");
  const [guests, setGuests] = useState("");
  const [notes, setNotes] = useState("");

  const buildingName = buildings.find((b) => b.id === buildingId)?.name ?? "";
  const disabled = !title.trim() || !date || !time;

  const buildUrl = () => {
    const start = new Date(`${date}T${time}`);
    const end = new Date(start.getTime() + Number(minutes || "30") * 60000);
    const url = new URL("https://calendar.google.com/calendar/render");
    url.searchParams.set("action", "TEMPLATE");
    url.searchParams.set("text", buildingName ? `${title.trim()} — ${buildingName}` : title.trim());
    url.searchParams.set("dates", `${calStamp(start)}/${calStamp(end)}`);
    if (notes.trim()) url.searchParams.set("details", notes.trim());
    if (buildingName) url.searchParams.set("location", buildingName);
    const emails = guests.split(/[,\s;]+/).filter((e) => e.includes("@"));
    if (emails.length) url.searchParams.set("add", emails.join(","));
    return url.toString();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="justify-start gap-2">
          <CalendarClock className="h-4 w-4" aria-hidden />
          Schedule a call
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Schedule a call</DialogTitle>
          <DialogDescription>
            Set up a call with your residence team, a funder or a housing official. We open a
            pre-filled calendar invite you can send from your own account.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {buildings.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="qa-call-building">Residence</Label>
              <Select value={buildingId} onValueChange={setBuildingId}>
                <SelectTrigger id="qa-call-building">
                  <SelectValue placeholder="Select a residence" />
                </SelectTrigger>
                <SelectContent>
                  {buildings.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="qa-call-title">Subject</Label>
            <Input id="qa-call-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qa-call-date">Date</Label>
              <Input
                id="qa-call-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qa-call-time">Time</Label>
              <Input
                id="qa-call-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qa-call-mins">Minutes</Label>
              <Input
                id="qa-call-mins"
                type="number"
                min={15}
                step={15}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qa-call-guests">Invite emails</Label>
            <Input
              id="qa-call-guests"
              placeholder="name@example.com, second@example.com"
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qa-call-notes">Agenda</Label>
            <Textarea
              id="qa-call-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            disabled={disabled}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(buildUrl());
                toast.success("Invite link copied");
              } catch {
                toast.error("Could not copy the link");
              }
            }}
          >
            Copy invite link
          </Button>
          <Button
            disabled={disabled}
            onClick={() => {
              window.open(buildUrl(), "_blank", "noopener,noreferrer");
              setOpen(false);
            }}
            className="gap-2"
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
            Open invite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Quick actions on the residence provider console: message residents, schedule a
 * call and refer a maintenance job — all one click from the top of the page.
 */
export function ProviderQuickActions({
  buildings,
  defaultAccommodationId,
  onMessageResidents,
}: {
  buildings: { id: string; name: string }[];
  defaultAccommodationId?: string;
  onMessageResidents: () => void;
}) {
  return (
    <Card className="mb-6">
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground sm:mr-1">
          Quick actions
        </p>
        <Button onClick={onMessageResidents} className="justify-start gap-2">
          <MessageSquare className="h-4 w-4" aria-hidden />
          Message residents
        </Button>
        <ScheduleCallDialog buildings={buildings} />
        <ProviderMaintenanceRequestDialog
          buildings={buildings}
          {...(defaultAccommodationId ? { defaultAccommodationId } : {})}
          trigger={
            <Button variant="outline" className="justify-start gap-2">
              <Wrench className="h-4 w-4" aria-hidden />
              Maintenance referral
            </Button>
          }
        />
      </CardContent>
    </Card>
  );
}
