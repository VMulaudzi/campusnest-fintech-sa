import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { Building2, GraduationCap, KeyRound, Wallet, Wrench, ShieldCheck, ChevronDown, School, DoorOpen } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { MODULE_ACCESS, fetchMyRoles, landingPathForRoles, useCan } from "@/lib/rbac";
import { AlumniSnapshotCard } from "@/components/alumni-snapshot-card";

export const Route = createFileRoute("/admin/dashboard")({
  // Providers, students and other non-console roles never see the global dashboard.
  beforeLoad: async () => {
    const roles = await fetchMyRoles();
    if (!roles.some((r) => MODULE_ACCESS.dashboard.includes(r))) {
      const to = landingPathForRoles(roles);
      if (to !== "/admin/dashboard") throw redirect({ to });
      throw redirect({ to: "/portal" });
    }
  },
  head: () => ({ meta: [{ title: "Dashboard — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Dashboard,
});

const useCount = (table: string, filters?: Record<string, string>) =>
  useQuery({
    queryKey: ["count", table, filters],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q: any = supabase.from(table as never).select("*", { count: "exact", head: true });
      if (filters) for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
  });

const useSum = (table: string, col: string, filters?: Record<string, string>) =>
  useQuery({
    queryKey: ["sum", table, col, filters],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q: any = supabase.from(table as never).select(col);
      if (filters) for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).reduce((s: number, r: Record<string, number>) => s + Number(r[col] ?? 0), 0);
    },
  });

function Stat({ icon: Icon, label, value, loading, onClick, active }: {
  icon: React.ComponentType<{ className?: string }>; label: string; value: string | number; loading: boolean;
  onClick?: () => void; active?: boolean;
}) {
  const clickable = !!onClick;
  return (
    <Card
      className={cn(
        "shadow-soft transition",
        clickable && "cursor-pointer hover:border-primary/40 hover:shadow-md",
        active && "border-primary ring-2 ring-primary/20",
      )}
      onClick={onClick}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick?.(); } } : undefined}
    >
      <CardContent className="flex items-start justify-between p-5">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          {loading ? <Skeleton className="mt-2 h-8 w-20" /> : (
            <p className="mt-2 font-serif text-2xl font-semibold">{value}</p>
          )}
          {clickable && (
            <p className="mt-1 text-[11px] text-muted-foreground flex items-center gap-1">
              <ChevronDown className={cn("h-3 w-3 transition-transform", active && "rotate-180")} />
              {active ? "Hide breakdown" : "View breakdown"}
            </p>
          )}
        </div>
        <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary/8 text-primary"><Icon className="h-5 w-5" /></span>
      </CardContent>
    </Card>
  );
}

const zar = (n: number) => "R " + n.toLocaleString("en-ZA", { maximumFractionDigits: 0 });

function Dashboard() {
  const accs = useCount("accommodations");
  const accredited = useCount("accommodations", { accreditation_status: "accredited" });
  const students = useCount("students");
  const activeLeases = useCount("allocations", { status: "active" });
  const openMaint = useCount("maintenance_requests", { status: "open" });
  const income = useSum("ledger_transactions", "amount", { direction: "income" });
  const expense = useSum("ledger_transactions", "amount", { direction: "expense" });
  const bursaryPaid = useSum("disbursements", "amount", { status: "paid" });
  const [showPortfolio, setShowPortfolio] = useState(false);
  const { canView } = useCan();

  return (
    <div>
      <PageHeader title="Overview" description="Live snapshot of your accommodation portfolio and finances." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Building2} label="Accommodations" value={accs.data ?? 0} loading={accs.isLoading}
          onClick={() => setShowPortfolio((v) => !v)} active={showPortfolio} />
        <Stat icon={ShieldCheck} label="Accredited" value={accredited.data ?? 0} loading={accredited.isLoading} />
        <Stat icon={GraduationCap} label="Students" value={students.data ?? 0} loading={students.isLoading} />
        <Stat icon={KeyRound} label="Active leases" value={activeLeases.data ?? 0} loading={activeLeases.isLoading} />
        <Stat icon={Wrench} label="Open maintenance" value={openMaint.data ?? 0} loading={openMaint.isLoading} />
        <Stat icon={Wallet} label="Bursaries paid" value={zar(bursaryPaid.data ?? 0)} loading={bursaryPaid.isLoading} />
        <Stat icon={Wallet} label="Income (ledger)" value={zar(income.data ?? 0)} loading={income.isLoading} />
        <Stat icon={Wallet} label="Expenditure (ledger)" value={zar(expense.data ?? 0)} loading={expense.isLoading} />
      </div>

      {showPortfolio && <PortfolioBreakdown />}

      {canView("alumni_office") && (
        <div className="mt-6">
          <AlumniSnapshotCard />
        </div>
      )}


      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card className="p-6 shadow-soft">
          <p className="font-serif text-lg font-semibold">Getting started</p>
          <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li>1. Add your <strong className="text-foreground">campuses</strong> and <strong className="text-foreground">accommodations</strong>.</li>
            <li>2. Load <strong className="text-foreground">students</strong> and open <strong className="text-foreground">applications</strong>.</li>
            <li>3. <strong className="text-foreground">Allocate</strong> rooms and run <strong className="text-foreground">intake asset verification</strong>.</li>
            <li>4. Onboard <strong className="text-foreground">funders</strong>, create <strong className="text-foreground">bursaries</strong>, and post <strong className="text-foreground">disbursements</strong>.</li>
            <li>5. Log <strong className="text-foreground">maintenance</strong> and reconcile via the <strong className="text-foreground">ledger</strong>.</li>
          </ol>
        </Card>
        <Card className="bg-hero p-6 text-primary-foreground shadow-soft">
          <p className="font-serif text-lg font-semibold">Reconciliation ready</p>
          <p className="mt-2 text-sm text-primary-foreground/80">
            Every disbursement and maintenance payment writes to the ledger, giving you per-student
            and per-institution reconciliation without a spreadsheet in sight.
          </p>
          <p className="mt-6 text-3xl font-serif font-semibold">
            {zar((income.data ?? 0) - (expense.data ?? 0))}
          </p>
          <p className="text-xs text-primary-foreground/70">Net position (income − expenditure)</p>
        </Card>
      </div>
    </div>
  );
}

type PortfolioRow = {
  universityId: string | null;
  universityName: string;
  campusId: string | null;
  campusName: string;
  accommodationId: string;
  accommodationName: string;
  accreditationStatus: string | null;
  capacity: number;
  active: number;
};

function usePortfolio() {
  return useQuery({
    queryKey: ["dashboard-portfolio"],
    queryFn: async (): Promise<PortfolioRow[]> => {
      const [univR, campR, accR, roomR, allocR] = await Promise.all([
        supabase.from("universities").select("id,name"),
        supabase.from("campuses").select("id,name,university_id"),
        supabase.from("accommodations").select("id,name,campus_id,accreditation_status"),
        supabase.from("rooms").select("id,accommodation_id,capacity"),
        supabase.from("allocations").select("id,room_id,status").eq("status", "active"),
      ]);
      for (const r of [univR, campR, accR, roomR, allocR]) if (r.error) throw r.error;

      const univById = new Map((univR.data ?? []).map((u) => [u.id, u.name as string]));
      const campById = new Map((campR.data ?? []).map((c) => [c.id, c]));
      const capByAcc = new Map<string, number>();
      const roomToAcc = new Map<string, string>();
      for (const r of roomR.data ?? []) {
        capByAcc.set(r.accommodation_id, (capByAcc.get(r.accommodation_id) ?? 0) + (r.capacity ?? 0));
        roomToAcc.set(r.id, r.accommodation_id);
      }
      const activeByAcc = new Map<string, number>();
      for (const a of allocR.data ?? []) {
        const accId = roomToAcc.get(a.room_id);
        if (!accId) continue;
        activeByAcc.set(accId, (activeByAcc.get(accId) ?? 0) + 1);
      }
      return (accR.data ?? []).map((a) => {
        const camp = a.campus_id ? campById.get(a.campus_id) : undefined;
        return {
          universityId: camp?.university_id ?? null,
          universityName: (camp?.university_id && univById.get(camp.university_id)) || "Unassigned",
          campusId: a.campus_id,
          campusName: camp?.name ?? "—",
          accommodationId: a.id,
          accommodationName: a.name,
          accreditationStatus: (a.accreditation_status as string) ?? null,
          capacity: capByAcc.get(a.id) ?? 0,
          active: activeByAcc.get(a.id) ?? 0,
        };
      });
    },
  });
}

function PortfolioBreakdown() {
  const { data, isLoading, error } = usePortfolio();
  const [openUni, setOpenUni] = useState<string | null>(null);

  if (isLoading) {
    return (
      <Card className="mt-6 p-6 shadow-soft">
        <Skeleton className="h-6 w-64" />
        <div className="mt-4 space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      </Card>
    );
  }
  if (error) return <Card className="mt-6 p-6 text-sm text-destructive">Failed to load portfolio.</Card>;

  // group by university
  const byUni = new Map<string, PortfolioRow[]>();
  for (const r of data ?? []) {
    const key = r.universityId ?? "__none__";
    if (!byUni.has(key)) byUni.set(key, []);
    byUni.get(key)!.push(r);
  }
  const unis = Array.from(byUni.entries()).map(([key, rows]) => {
    const capacity = rows.reduce((s, r) => s + r.capacity, 0);
    const active = rows.reduce((s, r) => s + r.active, 0);
    return { key, name: rows[0].universityName, rows, capacity, active, vacancy: Math.max(0, capacity - active) };
  }).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Card className="mt-6 shadow-soft">
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-serif text-lg font-semibold">Portfolio breakdown</p>
            <p className="text-sm text-muted-foreground">Buildings grouped by university, with active leases and vacancy.</p>
          </div>
          <Link to="/admin/accommodations" className="text-sm text-primary underline underline-offset-2">Manage accommodations →</Link>
        </div>

        <div className="mt-5 space-y-3">
          {unis.length === 0 && (
            <p className="text-sm text-muted-foreground">No accommodations yet. Add a campus and building to get started.</p>
          )}
          {unis.map((u) => {
            const open = openUni === u.key;
            const occ = u.capacity ? Math.round((u.active / u.capacity) * 100) : 0;
            return (
              <div key={u.key} className="rounded-lg border border-border/60 bg-card">
                <div className="flex w-full items-center gap-3 p-4">
                  <span className="grid h-9 w-9 place-items-center rounded-md bg-primary/10 text-primary">
                    <School className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    {u.key === "__none__" ? (
                      <span className="truncate font-medium text-foreground">{u.name}</span>
                    ) : (
                      <Link
                        to="/admin/universities/$universityId"
                        params={{ universityId: u.key }}
                        className="truncate font-medium text-foreground hover:text-primary underline underline-offset-2"
                      >
                        {u.name}
                      </Link>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {u.rows.length} building{u.rows.length === 1 ? "" : "s"} · {u.active}/{u.capacity} beds occupied · {u.vacancy} vacant
                    </p>
                  </div>
                  <div className="hidden w-40 sm:block">
                    <Progress value={occ} className="h-2" />
                    <p className="mt-1 text-right text-[11px] text-muted-foreground">{occ}% occupancy</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenUni(open ? null : u.key)}
                    aria-label={open ? "Hide buildings" : "Show buildings"}
                    className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-muted/60"
                  >
                    <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
                  </button>
                </div>

                {open && (
                  <div className="divide-y divide-border/50 border-t border-border/50">
                    {u.rows.sort((a, b) => a.accommodationName.localeCompare(b.accommodationName)).map((r) => {
                      const vacancy = Math.max(0, r.capacity - r.active);
                      const rowOcc = r.capacity ? Math.round((r.active / r.capacity) * 100) : 0;
                      return (
                        <div key={r.accommodationId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                          <span className="grid h-8 w-8 place-items-center rounded-md bg-muted text-muted-foreground">
                            <Building2 className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{r.accommodationName}</p>
                            <p className="text-xs text-muted-foreground">{r.campusName}</p>
                          </div>
                          {r.accreditationStatus && (
                            <Badge variant={r.accreditationStatus === "accredited" ? "default" : "secondary"} className="text-[10px]">
                              {r.accreditationStatus.replace(/_/g, " ")}
                            </Badge>
                          )}
                          <div className="flex items-center gap-4 text-xs">
                            <span className="flex items-center gap-1 text-muted-foreground">
                              <KeyRound className="h-3.5 w-3.5" /> {r.active} active
                            </span>
                            <span className="flex items-center gap-1 text-muted-foreground">
                              <DoorOpen className="h-3.5 w-3.5" /> {vacancy} vacant
                            </span>
                            <span className="font-medium">{rowOcc}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
