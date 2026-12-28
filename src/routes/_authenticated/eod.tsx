import { loadPeopleDetailedSafe } from "@/lib/people";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusDot, type DotTone } from "@/components/StatusDot";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Search, Columns, Table as TableIcon } from "lucide-react";
import type { Profile, EodCheckin, Task, Project } from "@/lib/types";
import { todayISO } from "@/lib/format";
import { TASK_EOD_COLS } from "@/lib/task-columns";
import { eodWindowFilter, fetchCompletedOutsideWindow, loadAllTasksSlim } from "@/lib/task-window";
import { eodService } from "@/services/eod";
import { workloadService, utilTone } from "@/services/workload";
import { carryForwardService } from "@/services/carry-forward";
import { toast } from "sonner";
import { useRealtimeTasks } from "@/hooks/use-realtime-tasks";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { ExecutiveMemberInspectionDrawer } from "./executive";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/eod")({
  component: EodBoardPage,
});

function EodBoardPage() {
  const { user, isManager } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [checkins, setCheckins] = useState<EodCheckin[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(false);

  // View & Filter State
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"split" | "table">("split");
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  // Completed tasks outside the board window, per member: only the table view's "Completed" fallback shows them.
  const [olderCompleted, setOlderCompleted] = useState<Record<string, number> | null>(null);
  const loadOlderCompleted = async () => {
    try {
      setOlderCompleted(await fetchCompletedOutsideWindow(todayISO()));
    } catch (err) {
      console.error("Failed to load older completed counts:", err);
    }
  };
  useEffect(() => {
    if (viewMode === "table") void loadOlderCompleted();
  }, [viewMode]);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [inspectedTask, setInspectedTask] = useState<Task | null>(null);

  const tasksRef = useRef<Task[]>([]);
  const fullAt = useRef(0);
  // Evaluated per request, so the window follows the date if the page stays open past midnight (the head-count
  // check in loadAllTasksSlim then notices the difference and re-reads in full).
  const windowApply = (q: any) => q.or(eodWindowFilter(todayISO()));
  const load = async () => {
    try {
      const [p, c, rows, { data: proj }] = await Promise.all([
        loadPeopleDetailedSafe(),
        eodService.listForDate(todayISO()),
        // Board numbers need every row but only a few columns; the member drawer loads that
        // member's full task history on demand (see below).
        // Open tasks + the ones completed today only (the board never reads older completed rows; their
        // per-member total loads on demand in table view). Changed rows only after the first load.
        loadAllTasksSlim<Task>(TASK_EOD_COLS, tasksRef.current, fullAt, windowApply),
        supabase.from("projects").select("id,name"),
      ]);
      setProfiles(p);
      setCheckins(c ?? []);
      tasksRef.current = rows;
      setTasks(rows);
      setProjects((proj ?? []) as Project[]);
    } catch (err) {
      console.error("Failed to load EOD board data:", err);
    }
  };

  useEffect(() => {
    load();
  }, []);
  // A task event only changes tasks: refresh just those (changed rows), not the people/projects/check-ins.
  // Events that arrive while a refresh is running collapse into ONE follow-up refresh.
  const taskRefresh = useRef<{ running: boolean; again: boolean }>({ running: false, again: false });
  const refreshTasks = async () => {
    const st = taskRefresh.current;
    if (st.running) {
      st.again = true;
      return;
    }
    st.running = true;
    try {
      do {
        st.again = false;
        try {
          const rows = await loadAllTasksSlim<Task>(TASK_EOD_COLS, tasksRef.current, fullAt, windowApply);
          tasksRef.current = rows;
          setTasks(rows);
          if (viewModeRef.current === "table") void loadOlderCompleted();
        } catch (err) {
          console.error("Failed to refresh EOD tasks:", err);
        }
      } while (st.again);
    } finally {
      st.running = false;
    }
  };
  useRealtimeTasks(refreshTasks, "eod-board-rt");
  // A member submitting their EOD only changes check-ins: refetch just those, not every task.
  useRealtimeRefresh(
    ["eod_checkins"],
    () => void eodService.listForDate(todayISO()).then((c) => setCheckins(c ?? [])).catch(() => undefined),
    "eod-checkins-rt",
  );

  // Full rows (every column, all history) for ONLY the member whose drawer is open.
  const drawerSig = useMemo(() => {
    if (!selectedMemberId) return "";
    let n = 0;
    let max = "";
    for (const t of tasks) {
      if (t.assigned_to !== selectedMemberId) continue;
      n++;
      if ((t.updated_at ?? "") > max) max = t.updated_at ?? "";
    }
    return `${n}|${max}`;
  }, [tasks, selectedMemberId]);
  const [drawerTasks, setDrawerTasks] = useState<{ memberId: string; rows: Task[] } | null>(null);
  useEffect(() => {
    if (!selectedMemberId) {
      setDrawerTasks(null);
      return;
    }
    let cancelled = false;
    supabase
      .from("tasks")
      .select("*")
      .eq("assigned_to", selectedMemberId)
      .then(({ data }) => {
        if (!cancelled) setDrawerTasks({ memberId: selectedMemberId, rows: (data ?? []) as Task[] });
      });
    return () => {
      cancelled = true;
    };
    // Re-read only when THIS member's rows changed (not after every refresh of the whole board).
  }, [selectedMemberId, drawerSig]);

  const todayStr = todayISO();
  const utils = workloadService.computeToday(tasks);
  const submittedMap = useMemo(() => new Map(checkins.map((c) => [c.user_id, c])), [checkins]);

  // Members expected to submit EOD: deactivated members (is_active = false) are left out. Their tasks and
  // history are untouched, and `profiles` (everyone) is still used for name lookups.
  const activeProfiles = useMemo(() => profiles.filter((p) => p.is_active !== false), [profiles]);

  // Derived KPIs
  const kpis = useMemo(() => {
    const totalMembers = activeProfiles.length;
    const submittedCount = checkins.length;
    const pendingSubmissionCount = Math.max(0, totalMembers - submittedCount);
    const submissionRate = totalMembers > 0 ? Math.round((submittedCount / totalMembers) * 100) : 0;

    const completedTodayTasks = tasks.filter((t) => {
      if (t.status !== "Completed") return false;
      const completedDay = t.completed_at ? t.completed_at.slice(0, 10) : "";
      return completedDay === todayStr;
    });

    const completedCount = completedTodayTasks.length;
    const totalActiveTasks = tasks.filter((t) => t.status !== "Completed" && t.status !== "On Hold").length;
    const totalBlockers = tasks.filter((t) => t.status === "Blocked").length;

    return {
      totalMembers,
      submittedCount,
      pendingSubmissionCount,
      submissionRate,
      completedCount,
      totalActiveTasks,
      totalBlockers,
    };
  }, [activeProfiles, checkins, tasks, todayStr]);

  // Split into Submitted vs Pending lists
  const { submittedMembers, pendingMembers } = useMemo(() => {
    const submitted: Profile[] = [];
    const pending: Profile[] = [];

    activeProfiles.forEach((p) => {
      const matchSearch =
        !search.trim() ||
        (p.display_name && p.display_name.toLowerCase().includes(search.toLowerCase())) ||
        (p.email && p.email.toLowerCase().includes(search.toLowerCase()));

      if (!matchSearch) return;

      if (submittedMap.has(p.id)) {
        submitted.push(p);
      } else {
        pending.push(p);
      }
    });

    return { submittedMembers: submitted, pendingMembers: pending };
  }, [activeProfiles, submittedMap, search]);

  // Bulk carry forward all members
  const runCarryForwardAll = async () => {
    if (!user) return;
    setBusy(true);
    let total = 0;
    let failed = 0;
    for (const p of activeProfiles) {
      const res = await carryForwardService.carryAllOverdue(user.id, p.id);
      total += res.ok;
      failed += res.failed;
    }
    setBusy(false);
    toast.success(
      `Carried forward ${total} incomplete task${total === 1 ? "" : "s"} to tomorrow${failed ? ` · ${failed} failed` : ""}`,
    );
    load();
  };

  // Individual member carry forward
  const runCarryForwardSingle = async (memberId: string, memberName: string) => {
    if (!user) return;
    setBusy(true);
    const res = await carryForwardService.carryAllOverdue(user.id, memberId);
    setBusy(false);
    if (res.ok > 0) {
      toast.success(`Carried forward ${res.ok} task(s) for ${memberName} to tomorrow!`);
    } else {
      toast.info(`No overdue or pending tasks to carry forward for ${memberName}.`);
    }
    load();
  };

  const snapshot = async () => {
    setBusy(true);
    try {
      // The snapshot stores all-time hours/completed totals, so it reads every task (once, on this click).
      const everything = await loadAllTasksSlim<Task>(TASK_EOD_COLS, undefined, { current: 0 });
      const n = await workloadService.snapshotToday(everything);
      toast.success(`Daily snapshot saved for ${n} member${n === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const memberActions = (p: Profile) => (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        size="sm"
        variant="ghost"
        onClick={(e) => {
          e.stopPropagation();
          runCarryForwardSingle(p.id, p.display_name);
        }}
        className="h-7 px-2 text-muted-foreground"
        title="Shift incomplete tasks to tomorrow"
      >
        Carry Forward
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={(e) => {
          e.stopPropagation();
          setSelectedMemberId(p.id);
        }}
        className="h-7 border-border bg-transparent px-2.5"
      >
        Inspect
      </Button>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-5 py-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-baseline gap-x-2 text-[15px] font-medium text-foreground">
            End-of-Day (EOD) Sign-Off
            <span className="text-xs font-normal tabular-nums text-muted-foreground">{todayStr}</span>
          </h1>
          <p className="text-xs text-muted-foreground">
            Review member check-ins, verify remaining tasks, and roll over incomplete work to tomorrow.
          </p>
        </div>

        {isManager && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={snapshot} disabled={busy} className="border-border bg-transparent">
              Save Snapshot
            </Button>
            <Button size="sm" onClick={runCarryForwardAll} disabled={busy}>
              Carry Forward All Tasks
            </Button>
          </div>
        )}
      </div>

      {/* KPI strip */}
      <div className="stat-strip grid grid-cols-2 sm:grid-cols-4">
        <Kpi
          label="EOD Progress"
          value={<>{kpis.submittedCount} <span className="text-xs font-normal text-muted-foreground">/ {kpis.totalMembers}</span></>}
          hint={`${kpis.submissionRate}% team checked-in today`}
        />
        <Kpi label="Tasks Done Today" value={kpis.completedCount} hint="Completed today" />
        <Kpi label="Incomplete Tasks" value={kpis.totalActiveTasks} hint="Pending / In Progress" />
        <Kpi
          label="Blockers"
          alert={kpis.totalBlockers > 0}
          value={kpis.totalBlockers}
          hint={kpis.totalBlockers > 0 ? "Blocked tasks require help" : "No blockers reported"}
        />
      </div>

      {/* Search and view */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search member by name or email..."
            aria-label="Search members"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 bg-transparent pl-8 text-xs md:text-xs"
          />
        </div>
        <div role="group" aria-label="View" className="flex items-center rounded-full border border-border p-0.5">
          {([["split", "Split Board", Columns], ["table", "Table View", TableIcon]] as const).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={viewMode === mode}
              onClick={() => setViewMode(mode)}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors",
                viewMode === mode ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Board View */}
      {viewMode === "split" ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {/* Section 1: Pending EOD Submission */}
          <MemberSection tone="warning" title="Pending EOD Check-in" count={pendingMembers.length} hint="Waiting for submission">
            {pendingMembers.map((p) => {
              const u = utils.get(p.id);
              const tone = u ? utilTone(u.planned_hours) : null;
              const memberTasks = tasks.filter((t) => t.assigned_to === p.id);
              const pendingTasks = memberTasks.filter((t) => t.status !== "Completed" && t.status !== "On Hold");
              const blockerTasks = memberTasks.filter((t) => t.status === "Blocked");

              return (
                <div key={p.id} onClick={() => setSelectedMemberId(p.id)} className={MEMBER_ROW}>
                  <div className="flex items-center justify-between gap-3">
                    <MemberName profile={p} />
                    {memberActions(p)}
                  </div>
                  <div className={MEMBER_META}>
                    <Fact label="Open Tasks">{pendingTasks.length}</Fact>
                    <Fact label="Est. Hours">{u?.planned_hours ?? 0}h</Fact>
                    <Fact label="Blockers" alert={blockerTasks.length > 0}>{blockerTasks.length}</Fact>
                    {tone && (
                      <span className="inline-flex items-center gap-1.5">
                        <StatusDot tone={LOAD_TONE[tone.label] ?? "neutral"} /> Load <span className="text-foreground">{tone.label}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {pendingMembers.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                {search.trim() ? "No pending members match your search." : "All team members have submitted their EOD reports today."}
              </p>
            )}
          </MemberSection>

          {/* Section 2: Submitted & Verified EOD */}
          <MemberSection tone="success" title="Submitted EOD Reports" count={submittedMembers.length} hint="EOD check-ins received">
            {submittedMembers.map((p) => {
              const c = submittedMap.get(p.id);
              const u = utils.get(p.id);
              const memberTasks = tasks.filter((t) => t.assigned_to === p.id);
              const completedToday = memberTasks.filter((t) => t.status === "Completed" && t.completed_at?.slice(0, 10) === todayStr);

              return (
                <div key={p.id} onClick={() => setSelectedMemberId(p.id)} className={MEMBER_ROW}>
                  <div className="flex items-center justify-between gap-3">
                    <MemberName profile={p} />
                    {memberActions(p)}
                  </div>
                  {c?.note && <p className="break-words pl-[38px] text-xs leading-relaxed text-foreground">{c.note}</p>}
                  <div className={MEMBER_META}>
                    <Fact label="Done Today">{c?.completed_count ?? completedToday.length}</Fact>
                    <Fact label="Remaining">{c?.pending_count ?? u?.active ?? 0} ({c?.remaining_hours ?? u?.planned_hours ?? 0}h)</Fact>
                    <Fact label="Blockers" alert={(c?.blocker_count ?? 0) > 0}>{c?.blocker_count ?? 0}</Fact>
                    <span className="tabular-nums">
                      {(c?.checkin_date as any) instanceof Date ? (c?.checkin_date as any).toISOString().slice(0, 10) : String(c?.checkin_date || todayStr)}
                    </span>
                  </div>
                </div>
              );
            })}
            {submittedMembers.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                {search.trim() ? "No submitted reports match your search." : "No EOD reports submitted yet for today."}
              </p>
            )}
          </MemberSection>
        </div>
      ) : (
        /* Full Table View */
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[920px] text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-4 py-2 font-medium">Team Member</th>
                <th className="px-3 py-2 font-medium">EOD Status</th>
                <th className="px-3 py-2 text-right font-medium">Done Today</th>
                <th className="px-3 py-2 text-right font-medium">Pending</th>
                <th className="px-3 py-2 text-right font-medium">Blockers</th>
                <th className="px-3 py-2 text-right font-medium">Remaining Hours</th>
                <th className="px-3 py-2 font-medium">Submitted Notes</th>
                <th className="px-4 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {activeProfiles
                .filter(
                  (p) =>
                    !search.trim() ||
                    p.display_name.toLowerCase().includes(search.toLowerCase()) ||
                    (p.email && p.email.toLowerCase().includes(search.toLowerCase())),
                )
                .map((p) => {
                  const c = submittedMap.get(p.id);
                  const u = utils.get(p.id);
                  const blockers = c?.blocker_count ?? u?.blocked ?? 0;

                  return (
                    <tr key={p.id} onClick={() => setSelectedMemberId(p.id)} className="cursor-pointer tabular-nums transition-colors hover:bg-raised">
                      <td className="px-4 py-2">
                        <MemberName profile={p} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <StatusDot tone={c ? "success" : "warning"} /> {c ? "Submitted" : "Pending"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-foreground">
                        {c?.completed_count ?? (u?.completed ?? 0) + (olderCompleted?.[p.id] ?? 0)}
                      </td>
                      <td className="px-3 py-2 text-right text-foreground">{c?.pending_count ?? u?.active ?? 0}</td>
                      <td className="px-3 py-2 text-right">
                        <span className={cn("inline-flex items-center gap-1.5", blockers > 0 ? "text-foreground" : "text-muted-foreground")}>
                          {blockers > 0 && <StatusDot tone="danger" />} {blockers}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-foreground">{c?.remaining_hours ?? u?.planned_hours ?? 0}h</td>
                      <td className="max-w-xs truncate px-3 py-2 text-muted-foreground" title={c?.note || undefined}>
                        {c?.note || "—"}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex justify-end">{memberActions(p)}</div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}

      {/* Full Member Inspection Drawer */}
      {selectedMemberId && drawerTasks?.memberId === selectedMemberId && (
        <ExecutiveMemberInspectionDrawer
          memberId={selectedMemberId}
          onClose={() => setSelectedMemberId(null)}
          profiles={profiles}
          tasks={drawerTasks.rows}
          projects={projects}
          checkins={checkins}
        />
      )}

      {/* Universal Task Inspection Dialog */}
      {inspectedTask && (
        <TaskDetailModal
          task={inspectedTask}
          open={!!inspectedTask}
          onOpenChange={(open) => {
            if (!open) setInspectedTask(null);
          }}
          assignedProfile={profiles.find((p) => p.id === inspectedTask.assigned_to) || null}
        />
      )}
    </div>
  );
}

/* ---- Presentation helpers ---- */

const MEMBER_ROW = "cursor-pointer space-y-1.5 px-4 py-2.5 transition-colors hover:bg-raised";
const MEMBER_META = "flex flex-wrap items-center gap-x-4 gap-y-1 pl-[38px] text-xs text-muted-foreground";
const LOAD_TONE: Record<string, DotTone> = { Overloaded: "danger", "Near limit": "warning" };

function Kpi({ label, value, hint, alert = false }: { label: string; value: React.ReactNode; hint: string; alert?: boolean }) {
  return (
    <div className="bg-card px-4 py-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {alert && <StatusDot tone="danger" />} {label}
      </div>
      <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</div>
      <div className="text-[11px] text-muted-foreground">{hint}</div>
    </div>
  );
}

function MemberSection({ tone, title, count, hint, children }: { tone: DotTone; title: string; count: number; hint: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <StatusDot tone={tone} />
        <h2 className="text-[13px] font-medium text-foreground">{title}</h2>
        <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
        <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">{hint}</span>
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

function MemberName({ profile: p }: { profile: Profile }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar className="h-7 w-7 shrink-0">
        {p.avatar_url ? (
          <AvatarImage src={p.avatar_url} alt={p.display_name} />
        ) : (
          <AvatarFallback className="bg-accent text-[10px] font-semibold text-muted-foreground">
            {p.display_name.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        )}
      </Avatar>
      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-foreground">{p.display_name}</div>
        <div className="truncate text-[11px] text-muted-foreground">{p.email}</div>
      </div>
    </div>
  );
}

function Fact({ label, alert = false, children }: { label: string; alert?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {alert && <StatusDot tone="danger" />}
      {label} <span className="tabular-nums text-foreground">{children}</span>
    </span>
  );
}
