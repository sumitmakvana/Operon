import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { CapacityGrid, type CapacityGridColumn } from "@/components/grid/CapacityGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Users,
  TrendingUp,
  Clock,
  AlertOctagon,
  Search,
  Plus,
  Briefcase,
  Info,
  Table,
  Grid,
  MoreVertical,
  UserPlus,
  BarChart2,
  CheckCircle2,
  ListTodo,
  ChevronDown,
  ChevronUp,
  Filter,
  Eye,
  Calendar,
  History as HistoryIcon,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Pencil,
  Play,
  CheckCircle,
  ExternalLink,
  Layers,
  Sparkles,
  Zap,
  Gauge,
  Rows3,
  Pause,
  FileSpreadsheet,
  Palmtree,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import type { Profile, Task, Project, TaskStatus } from "@/lib/types";
import { formatHoursMins, toLocalISO } from "@/lib/format";
import { getTodayDateStr, formatToDateStr, isTaskCompletedToday } from "@/lib/task-date-utils";
import { USE_DUE_DATE_AND_PLANNED_FALLBACK, completionDateStr, reportBucketDate, reportHours } from "@/lib/task-reporting-config";
import { countOlderCompleted, fetchOlderCompleted, fetchRecentTasks, mergeById, refreshRecentTasks, windowCutoff, type TaskWithWorklogs } from "@/lib/task-window";
import { TaskFormDialog } from "@/components/TaskFormDialog";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { ExecutiveMemberInspectionDrawer } from "./executive";
import { StatusBadge } from "@/components/StatusBadge";
import { PriorityBadge } from "@/components/PriorityBadge";
import { TaskHoursBadges } from "@/components/TaskHoursBadges";
import { getRolesShared, useAuth } from "@/hooks/use-auth";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { realtimeCovered, slowChanging, useRefreshScheduler } from "@/lib/smart-query";
import { TeamReviewQueue } from "@/components/review/TeamReviewQueue";
import { isReviewAging, reviewSubmittedAt } from "@/lib/review";
import { tasksService } from "@/services/tasks";
import { leavesService } from "@/services/leaves";
import { holidaysService, workSettingsService } from "@/services/operations";
import { LOAD_STATUS_LABEL, leaveToday, loadRulesFrom, memberDay, type LoadContext } from "@/lib/workload-rules";
import { LoadBar, LoadPill, MemberTodayList } from "@/components/capacity/MemberTodayList";
import { MemberLogCalendar } from "@/components/capacity/MemberLogCalendar";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { CompletionBadges } from "@/components/CompletionBadges";

export const Route = createFileRoute("/_authenticated/team-capacity")({
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    // Same session cache as the layout and useAuth(): no extra user_roles request per navigation.
    const roles = await getRolesShared(data.user.id);
    const set = new Set<string>(roles);
    if (!set.has("admin") && !set.has("manager")) {
      throw redirect({ to: "/today" });
    }
  },
  component: TeamCapacityPage,
});

function MemberProjectsBadge({
  projectsBreakdown,
}: {
  projectsBreakdown?: Array<{
    projectName: string;
    tasks: Task[];
    activeTask?: Task;
    queuedTask?: Task;
    completedTodayCount: number;
    totalPlannedHours: number;
  }>;
}) {
  if (!projectsBreakdown || projectsBreakdown.length <= 1) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-muted/60 text-foreground border border-border/80 hover:bg-accent hover:border-border shrink-0 transition-colors cursor-pointer"
          title="Click to view cross-project workload"
        >
          <Layers className="h-2.5 w-2.5 text-foreground shrink-0" />
          <span>{projectsBreakdown.length} Projects</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2.5 bg-popover border-border text-xs z-[9999] shadow-xl space-y-2">
        <div className="flex items-center justify-between border-b border-border/40 pb-1.5">
          <span className="font-semibold text-foreground flex items-center gap-1.5 text-xs">
            <Layers className="h-3.5 w-3.5 text-foreground" />
            Cross-Project Workload
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">{projectsBreakdown.length} Projects</span>
        </div>
        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
          {projectsBreakdown.map((proj) => (
            <div key={proj.projectName} className="p-2 rounded bg-muted/20 border border-border/40 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2 font-medium">
                <span className="text-foreground font-semibold truncate flex items-center gap-1">
                  <Briefcase className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span className="truncate">{proj.projectName}</span>
                </span>
                {proj.activeTask ? (
                  <span className="text-[9px] font-mono font-medium px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 shrink-0">
                    Active
                  </span>
                ) : proj.totalPlannedHours > 0 ? (
                  <span className="text-[9px] font-mono text-muted-foreground shrink-0">{proj.totalPlannedHours}h queued</span>
                ) : (
                  <span className="text-[9px] font-mono text-muted-foreground/60 shrink-0">Idle</span>
                )}
              </div>
              {proj.activeTask ? (
                <div className="text-[11px] text-foreground font-medium truncate flex items-center gap-1.5 pl-0.5">
                  <Play className="h-3 w-3 text-blue-400 fill-blue-400 shrink-0" />
                  <span className="truncate" title={proj.activeTask.task_name}>{proj.activeTask.task_name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground ml-auto shrink-0">{proj.activeTask.planned_hours || 0}h</span>
                </div>
              ) : proj.queuedTask ? (
                <div className="text-[11px] text-muted-foreground font-medium truncate flex items-center gap-1.5 pl-0.5">
                  <Clock className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                  <span className="truncate" title={proj.queuedTask.task_name}>{proj.queuedTask.task_name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground/70 ml-auto shrink-0">{proj.queuedTask.planned_hours || 0}h</span>
                </div>
              ) : (
                <div className="text-[10px] text-muted-foreground/60 italic pl-0.5">No active or queued tasks</div>
              )}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}


function TeamCapacityPage() {
  const { user, isManager } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState("all");
  // Card view is the default on every screen size.
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(new Set());
  const toggleProject = (name: string) =>
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  // Members: what each person does today. Projects: the same people by project (default). Log: hours logged per day.
  const [groupBy, setGroupBy] = useState<"member" | "project" | "log">("project");
  // Members and projects each keep their own view.
  const [viewModes, setViewModes] = useState<Record<"member" | "project", "table" | "card" | "grid">>({ member: "card", project: "table" });
  const viewMode = groupBy === "log" ? "table" : viewModes[groupBy];
  const setViewMode = (mode: "table" | "card" | "grid") => setViewModes((prev) => ({ ...prev, [groupBy]: mode }));
  const [selectedAssignMemberId, setSelectedAssignMemberId] = useState<string | null>(null);
  const [selectedPresetProjectName, setSelectedPresetProjectName] = useState<string | null>(null);
  const [showActiveOnly, setShowActiveOnly] = useState<boolean>(true);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [inspectMemberId, setInspectMemberId] = useState<string | null>(null);

  // Universal Task Details Inspection Modal
  const [inspectTaskItem, setInspectTaskItem] = useState<{ task: Task; profile?: Profile } | null>(null);

  // Mini Modals state
  const [activeTaskModalItem, setActiveTaskModalItem] = useState<{ task: Task; member: Profile } | null>(null);
  const [upcomingTasksModalItem, setUpcomingTasksModalItem] = useState<{ member: Profile; tasks: Task[] } | null>(null);
  const [completedTodayModalItem, setCompletedTodayModalItem] = useState<{ member: Profile; tasks: Task[]; totalHours: number } | null>(null);
  const [inspectProjectModalItem, setInspectProjectModalItem] = useState<any | null>(null);

  // Completed History expandable rows state
  const [expandedHistoryMemberIds, setExpandedHistoryMemberIds] = useState<Record<string, boolean>>({});

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 25;

  // Running timers and the date move on while the page is open.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const todayStr = useMemo(() => getTodayDateStr(), [nowMs]);

  // Compute yesterday string (YYYY-MM-DD)
  const yesterdayStr = useMemo(() => {
    try {
      const d = new Date(todayStr);
      d.setDate(d.getDate() - 1);
      return d.toISOString().slice(0, 10);
    } catch {
      return "";
    }
  }, [todayStr]);

  // 1. Fetch profiles & user_roles (Real DB)
  const { data: profiles = [] } = useQuery({
    queryKey: ["capacity-profiles"],
    queryFn: async () => {
      const [{ data: profs }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("*").order("display_name"),
        supabase.from("user_roles").select("user_id, role"),
      ]);

      const rolesMap = new Map<string, string>();
      (roles ?? []).forEach((r) => {
        if (r.user_id && r.role) rolesMap.set(r.user_id, r.role);
      });

      return (profs ?? []).map((p) => ({
        ...p,
        role: rolesMap.get(p.id) || "member",
      })) as (Profile & { role?: string; team_id?: string })[];
    },
    // People and roles hardly ever change: reused for minutes, never refetched on tab focus.
    ...slowChanging(),
  });

  // 2. Fetch tasks & worklogs (Real DB).
  // Windowed: open tasks + completed in the last RECENT_COMPLETED_DAYS, worklogs embedded so only
  // those tasks' worklogs are sent. Older completed tasks are counted (KPI total) and loaded per
  // member when their history dialog opens.
  // Realtime refreshes fetch only what changed (see refreshRecentTasks); a full load happens first, on a
  // new day, when the delta fails, and every FULL_RELOAD_MS.
  const fullLoad = useRef<{ at: number; cutoff: string } | null>(null);
  const { data: tasks = [] } = useQuery({
    queryKey: ["capacity-tasks"],
    queryFn: async () => {
      const cutoff = windowCutoff();
      const todayLocal = toLocalISO(new Date());
      const prev = queryClient.getQueryData<Task[]>(["capacity-tasks"]);
      const f = fullLoad.current;
      if (prev && f && f.cutoff === cutoff && Date.now() - f.at < 5 * 60_000) {
        try {
          return (await refreshRecentTasks(prev as TaskWithWorklogs[], cutoff, todayLocal)) as Task[];
        } catch (err) {
          console.warn("Delta refresh failed; reloading everything:", err);
        }
      }
      const rows = (await fetchRecentTasks(cutoff, todayLocal)) as Task[];
      fullLoad.current = { at: Date.now(), cutoff };
      return rows;
    },
    // Kept fresh by Socket.IO events (below) and the channel layer's reconnect / tab-return catch-up, so no
    // refetch on focus; a remount after 30s still reloads.
    ...realtimeCovered(),
  });

  const { data: olderCompletedCount = 0 } = useQuery({
    queryKey: ["capacity-tasks", "older-count"],
    queryFn: () => countOlderCompleted(windowCutoff()),
    ...realtimeCovered(),
  });

  // Older completed tasks per member, loaded when that member's history dialog opens.
  const [olderByMember, setOlderByMember] = useState<Record<string, Task[]>>({});

  // 3. Fetch teams (Real DB)
  const { data: teams = [] } = useQuery({
    queryKey: ["capacity-teams"],
    queryFn: async () => {
      const { data } = await supabase.from("teams").select("id, name");
      return (data ?? []) as Array<{ id: string; name: string }>;
    },
    ...slowChanging(),
  });

  // 4. Fetch projects (Real DB)
  const { data: projects = [] } = useQuery({
    queryKey: ["capacity-projects"],
    queryFn: async () => {
      const { data } = await supabase.from("projects").select("id, name, client, status");
      return (data ?? []) as Project[];
    },
    ...slowChanging(),
  });

  // 5. Fetch active leaves for today (Real DB)
  const { data: activeLeavesToday = [] } = useQuery({
    queryKey: ["capacity-active-leaves", todayStr],
    queryFn: async () => {
      const leaves = await leavesService.getLeaves({ startDate: todayStr, endDate: todayStr, status: "__all" });
      return leaves || [];
    },
    ...realtimeCovered(),
  });

  // 6. Rules for today's load (Settings > Operations) and office holidays
  const { data: workSettings } = useQuery({
    queryKey: ["capacity-work-settings"],
    queryFn: () => workSettingsService.get(),
    ...slowChanging(),
  });
  const { data: holidayRows } = useQuery({
    queryKey: ["capacity-holidays"],
    queryFn: () => holidaysService.list(),
    ...slowChanging(),
  });
  const loadCtx = useMemo<LoadContext>(
    () => ({
      today: todayStr,
      nowMs: Math.max(nowMs, Date.now()),
      rules: loadRulesFrom(workSettings),
      holidays: new Set((holidayRows ?? []).map((d) => String(d.calendar_date).slice(0, 10))),
    }),
    // `tasks`: a refresh can bring a timer that started after the last minute tick.
    [todayStr, nowMs, workSettings, holidayRows, tasks],
  );
  const rules = loadCtx.rules;

  // Realtime (Socket.IO; no polling): task and worklog changes refresh the task data, leave changes
  // refresh availability. The channel layer also refetches after a reconnect / long tab absence.
  // A burst of events (or a local save plus its realtime echo) becomes one delta refresh, after the last one.
  const refresh = useRefreshScheduler(queryClient);
  useRealtimeRefresh(["tasks", "task_worklogs"], () => refresh.schedule(["capacity-tasks"]), "capacity-tasks-rt");
  useRealtimeRefresh(["leaves"], () => refresh.schedule(["capacity-active-leaves"]), "capacity-leaves-rt");

  // Extract ALL unique project names
  const allProjectsList = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((pr) => {
      if (pr.name && pr.name.trim()) {
        const clean = pr.name.trim();
        map.set(clean.toLowerCase(), clean);
      }
    });
    tasks.forEach((t) => {
      if (t.project_name && t.project_name.trim()) {
        const clean = t.project_name.trim();
        if (!map.has(clean.toLowerCase())) {
          map.set(clean.toLowerCase(), clean);
        }
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [projects, tasks]);

  // People counted in capacity: deactivated members (is_active = false) are left out. Their tasks and
  // history are untouched, and `profiles` (everyone) is still used for name lookups.
  const activeProfiles = useMemo(() => profiles.filter((p) => p.is_active !== false), [profiles]);

  // Member Data Aggregation
  const memberData = useMemo(() => {
    return activeProfiles.map((p) => {
      const memberTasks = tasks.filter((t) => t.assigned_to === p.id);
      const activeTasks = memberTasks.filter((t) => t.status === "In Progress");
      const upcomingTasks = memberTasks.filter(
        (t) => t.status === "To Do" || (t.status as string) === "Pending",
      );
      const completedTasks = mergeById<Task>(
        memberTasks.filter((t) => t.status === "Completed"),
        olderByMember[p.id] ?? [],
      );
      const blockedTasks = memberTasks.filter((t) => t.status === "Blocked");
      const inReviewTasks = memberTasks.filter((t) => t.status === "In Review");

      const overdueTasks = memberTasks.filter((t) => {
        if (t.status === "Completed") return false;
        if (!t.due_date) return false;
        const due = formatToDateStr(t.due_date) || t.due_date.slice(0, 10);
        return due < todayStr;
      });

      const { leave: activeLeave, isOnLeave, isHalfDay, isWfh } = leaveToday(p.id, activeLeavesToday);

      // Today's load (see lib/workload-rules.ts)
      const day = memberDay(memberTasks, { isOnLeave, isHalfDay }, loadCtx);

      // Backlog: planned hours of everything still open, whatever the day.
      const queuedHours =
        Math.round(memberTasks.reduce((s, t) => (t.status !== "Completed" ? s + Number(t.planned_hours ?? 0) : s), 0) * 100) / 100;

      // --- Completed Today ---
      const completedTodayTasks = memberTasks.filter((t) => isTaskCompletedToday(t, todayStr));
      const rawCompletedTodayHours = completedTodayTasks.reduce(
        (sum, t) => sum + Number(t.actual_hours || t.planned_hours || 0),
        0,
      );
      const completedTodayHours = Math.round(rawCompletedTodayHours * 100) / 100;

      // --- Completed History ---
      const pastCompletedTasks = completedTasks.filter((t) => {
        const compDate =
          (t.completed_at ? formatToDateStr(t.completed_at) : null) ||
          (t.updated_at ? formatToDateStr(t.updated_at) : null);
        return compDate && compDate < todayStr;
      });

      const historyDateMap = new Map<
        string,
        { dateStr: string; formattedDate: string; relativeLabel: string; totalHours: number; tasks: Task[] }
      >();

      pastCompletedTasks.forEach((t) => {
        // Legacy: grouped by completion day. New (flag on): grouped by due date, falling back to completion day.
        const compDate =
          (USE_DUE_DATE_AND_PLANNED_FALLBACK
            ? reportBucketDate(t)
            : (t.completed_at ? formatToDateStr(t.completed_at) : null) ||
              (t.updated_at ? formatToDateStr(t.updated_at) : null)) ||
          "Older";

        if (!historyDateMap.has(compDate)) {
          let formattedDate = compDate;
          let relativeLabel = "";
          try {
            const d = new Date(compDate);
            if (!isNaN(d.getTime())) {
              formattedDate = d.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              });

              if (compDate === yesterdayStr) {
                relativeLabel = "Yesterday";
              } else {
                const todayD = new Date(todayStr);
                const diffTime = todayD.getTime() - d.getTime();
                const diffDays = Math.round(diffTime / (1000 * 3600 * 24));
                if (diffDays > 1) relativeLabel = `${diffDays} Days Ago`;
              }
            }
          } catch {
            formattedDate = compDate;
          }

          historyDateMap.set(compDate, {
            dateStr: compDate,
            formattedDate,
            relativeLabel,
            totalHours: 0,
            tasks: [],
          });
        }

        const entry = historyDateMap.get(compDate)!;
        entry.tasks.push(t);
        entry.totalHours = Math.round((entry.totalHours + (USE_DUE_DATE_AND_PLANNED_FALLBACK ? reportHours(t) : Number(t.actual_hours || t.planned_hours || 0))) * 10) / 10;
      });

      const historyList = Array.from(historyDateMap.values()).sort((a, b) =>
        b.dateStr.localeCompare(a.dateStr)
      );

      const yesterdayEntry = historyList.find((h) => h.dateStr === yesterdayStr || h.relativeLabel === "Yesterday");
      const completedYesterdayHours = yesterdayEntry ? Math.round(yesterdayEntry.totalHours * 10) / 10 : 0;
      const completedYesterdayCount = yesterdayEntry ? yesterdayEntry.tasks.length : 0;

      const dbRole = p.role || "member";
      const title =
        dbRole === "admin"
          ? "Admin / Lead"
          : dbRole === "manager"
          ? "Manager"
          : "Team Member";

      const teamName = p.team_id
        ? teams.find((tm) => tm.id === p.team_id)?.name || "General Team"
        : "General Team";

      const realProjectSkills = Array.from(
        new Set(memberTasks.map((t) => t.project_name).filter(Boolean)),
      ) as string[];

      const projectMap = new Map<
        string,
        {
          projectName: string;
          tasks: Task[];
          activeTask?: Task;
          queuedTask?: Task;
          completedTodayCount: number;
          totalPlannedHours: number;
        }
      >();

      memberTasks.forEach((t) => {
        const pName = t.project_name?.trim() || "General Workspace";
        if (!projectMap.has(pName)) {
          projectMap.set(pName, {
            projectName: pName,
            tasks: [],
            completedTodayCount: 0,
            totalPlannedHours: 0,
          });
        }
        const item = projectMap.get(pName)!;
        item.tasks.push(t);
        if (t.status === "In Progress" && !item.activeTask) {
          item.activeTask = t;
        }
        if ((t.status === "To Do" || (t.status as string) === "Pending") && !item.queuedTask) {
          item.queuedTask = t;
        }
        if (isTaskCompletedToday(t, todayStr)) {
          item.completedTodayCount++;
        }
        if (t.status !== "Completed") {
          item.totalPlannedHours = Math.round((item.totalPlannedHours + Number(t.planned_hours || 0)) * 10) / 10;
        }
      });

      const projectsBreakdown = Array.from(projectMap.values()).sort((a, b) => {
        const aActive = a.activeTask ? 1 : 0;
        const bActive = b.activeTask ? 1 : 0;
        return bActive - aActive;
      });

      const mainProjectName = realProjectSkills[0] || "General Workspace";

      return {
        profile: p,
        memberTasks,
        activeTasks,
        upcomingTasks,
        completedTasks,
        blockedTasks,
        overdueTasks,
        inReviewTasks,
        day,
        capacityPct: day.pct,
        capacityStatus: day.status,
        title,
        skills: realProjectSkills,
        projectsBreakdown,
        mainProjectName,
        teamName,
        queuedHours,
        isLowQueue: queuedHours < 16,
        activeLeave,
        isOnLeave,
        isHalfDay,
        isWfh,
        completedTodayTasks,
        completedTodayHours,
        historyList,
        yesterdayEntry,
        completedYesterdayHours,
        completedYesterdayCount,
      };
    });
  }, [activeProfiles, tasks, teams, todayStr, yesterdayStr, olderByMember, activeLeavesToday, loadCtx]);

  // Filtered Members
  const filteredMembers = useMemo(() => {
    return memberData.filter((item) => {
      const p = item.profile;
      const matchSearch =
        !search.trim() ||
        p.display_name.toLowerCase().includes(search.toLowerCase()) ||
        (p.email && p.email.toLowerCase().includes(search.toLowerCase())) ||
        item.title.toLowerCase().includes(search.toLowerCase()) ||
        item.teamName.toLowerCase().includes(search.toLowerCase()) ||
        item.mainProjectName.toLowerCase().includes(search.toLowerCase()) ||
        item.skills.some((s) => s.toLowerCase().includes(search.toLowerCase())) ||
        item.memberTasks.some((t) => t.task_name.toLowerCase().includes(search.toLowerCase()));

      const matchTeam =
        teamFilter === "all" ||
        item.teamName.toLowerCase() === teamFilter.toLowerCase() ||
        p.team_id === teamFilter;

      const matchProject =
        projectFilter === "all" ||
        item.skills.some((s) => s.toLowerCase().includes(projectFilter.toLowerCase())) ||
        item.memberTasks.some((t) => t.project_name?.toLowerCase().includes(projectFilter.toLowerCase()));

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "completed" && item.completedTodayTasks.length > 0) ||
        (statusFilter === "in_progress" && item.activeTasks.length > 0) ||
        (statusFilter === "in_review" && item.inReviewTasks.length > 0) ||
        (statusFilter === "to_do" && item.upcomingTasks.length > 0) ||
        (statusFilter === "overdue" && item.overdueTasks.length > 0) ||
        (statusFilter === "low_queue" && item.isLowQueue);

      const matchAvailability =
        availabilityFilter === "all" ||
        (availabilityFilter === "low_queue" ? item.isLowQueue : item.capacityStatus === availabilityFilter);

      return matchSearch && matchTeam && matchProject && matchStatus && matchAvailability;
    });
  }, [memberData, search, teamFilter, projectFilter, statusFilter, availabilityFilter]);

  const isFilterActive =
    search.trim() !== "" ||
    teamFilter !== "all" ||
    projectFilter !== "all" ||
    statusFilter !== "all" ||
    availabilityFilter !== "all";

  const filterSummaryText = useMemo(() => {
    if (!isFilterActive) return null;
    const parts: string[] = [];
    if (statusFilter === "completed") {
      const tasksDone = filteredMembers.reduce((s, m) => s + m.completedTodayTasks.length, 0);
      const hoursDone = Math.round(filteredMembers.reduce((s, m) => s + m.completedTodayHours, 0) * 100) / 100;
      parts.push(`Completed Today (${filteredMembers.length} members, ${tasksDone} tasks, ${hoursDone}h logged)`);
    } else if (statusFilter === "in_progress") {
      const activeCount = filteredMembers.reduce((s, m) => s + m.activeTasks.length, 0);
      parts.push(`In Progress Work (${filteredMembers.length} members, ${activeCount} active tasks)`);
    } else if (statusFilter === "in_review") {
      const reviewCount = filteredMembers.reduce((s, m) => s + m.inReviewTasks.length, 0);
      parts.push(`In Review (${filteredMembers.length} members, ${reviewCount} waiting for review)`);
    } else if (statusFilter === "to_do") {
      const toDoCount = filteredMembers.reduce((s, m) => s + m.upcomingTasks.length, 0);
      parts.push(`Queued To Do (${filteredMembers.length} members, ${toDoCount} pending tasks)`);
    } else if (statusFilter === "overdue") {
      const overdueCount = filteredMembers.reduce((s, m) => s + m.overdueTasks.length, 0);
      parts.push(`Overdue Tasks (${filteredMembers.length} members, ${overdueCount} past due)`);
    }

    if (availabilityFilter === "low_queue") parts.push("⚡ Low Backlog (<16h)");
    else if (availabilityFilter !== "all") parts.push(`${LOAD_STATUS_LABEL[availabilityFilter as keyof typeof LOAD_STATUS_LABEL]} today`);

    if (teamFilter !== "all") parts.push(`Team: ${teamFilter}`);
    if (projectFilter !== "all") parts.push(`Project: ${projectFilter}`);
    if (search.trim()) parts.push(`Search: "${search}"`);

    return parts.join(" • ");
  }, [isFilterActive, statusFilter, availabilityFilter, teamFilter, projectFilter, search, filteredMembers]);

  // 5. Group data by project for Project View
  const projectGroupedData = useMemo(() => {
    const groupMap = new Map<
      string,
      {
        projectName: string;
        clientName: string;
        membersMap: Map<
          string,
          {
            profile: Profile;
            title: string;
            teamName: string;
            tasks: Task[];
            activeTasks: Task[];
            upcomingTasks: Task[];
            completedTodayTasks: Task[];
            overdueTasks: Task[];
            totalPlannedHours: number;
            totalActualHours: number;
          }
        >;
      }
    >();

    filteredMembers.forEach((item) => {
      const p = item.profile;
      const memberTasks = item.memberTasks;

      // Filter tasks strictly according to statusFilter and showActiveOnly
      let tasksToProcess = memberTasks;
      if (statusFilter === "completed") {
        tasksToProcess = memberTasks.filter((t) => isTaskCompletedToday(t, todayStr));
      } else if (statusFilter === "in_progress") {
        tasksToProcess = memberTasks.filter((t) => t.status === "In Progress");
      } else if (statusFilter === "in_review") {
        tasksToProcess = memberTasks.filter((t) => t.status === "In Review");
      } else if (statusFilter === "to_do") {
        tasksToProcess = memberTasks.filter((t) => t.status === "To Do" || (t.status as string) === "Pending");
      } else if (statusFilter === "overdue") {
        tasksToProcess = memberTasks.filter((t) => {
          if (t.status === "Completed") return false;
          if (!t.due_date) return false;
          const due = formatToDateStr(t.due_date) || t.due_date.slice(0, 10);
          return due < todayStr;
        });
      } else if (showActiveOnly) {
        tasksToProcess = memberTasks.filter((t) => t.status !== "Completed");
      }

      tasksToProcess.forEach((t) => {
        const rawPName = t.project_name && t.project_name.trim() ? t.project_name.trim() : "Unassigned / General";
        const key = rawPName.toLowerCase();
        const projClient = t.client || projects.find((pr) => pr.name?.toLowerCase() === key)?.client || "Internal Client";

        if (!groupMap.has(key)) {
          groupMap.set(key, { projectName: rawPName, clientName: projClient, membersMap: new Map() });
        }
        const group = groupMap.get(key)!;
        if (!group.membersMap.has(p.id)) {
          group.membersMap.set(p.id, {
            profile: p,
            title: item.title,
            teamName: item.teamName,
            tasks: [],
            activeTasks: [],
            upcomingTasks: [],
            completedTodayTasks: [],
            overdueTasks: [],
            totalPlannedHours: 0,
            totalActualHours: 0,
          });
        }
        const mEntry = group.membersMap.get(p.id)!;
        mEntry.tasks.push(t);
        mEntry.totalPlannedHours = Math.round((mEntry.totalPlannedHours + Number(t.planned_hours || 0)) * 100) / 100;
        mEntry.totalActualHours = Math.round((mEntry.totalActualHours + Number(t.actual_hours || 0)) * 100) / 100;
      });
    });

    const result = Array.from(groupMap.values()).map((g) => {
      const membersList = Array.from(g.membersMap.values()).map((m) => {
        const { leave: activeLeave, isOnLeave, isWfh } = leaveToday(m.profile.id, activeLeavesToday);
        const activeTasks = isOnLeave ? [] : m.tasks.filter((t) => t.status === "In Progress");
        const upcomingTasks = m.tasks.filter((t) => t.status === "To Do" || (t.status as string) === "Pending");
        const completedTodayTasks = m.tasks.filter((t) => isTaskCompletedToday(t, todayStr));
        const overdueTasks = m.tasks.filter((t) => {
          if (t.status === "Completed") return false;
          if (!t.due_date) return false;
          const due = formatToDateStr(t.due_date) || t.due_date.slice(0, 10);
          return due < todayStr;
        });

        return {
          ...m,
          activeLeave,
          isOnLeave,
          isWfh,
          activeTasks,
          upcomingTasks,
          completedTodayTasks,
          overdueTasks,
        };
      });

      // Filter members if statusFilter is active so members with 0 matching tasks for this project are omitted
      const filteredMembersList = statusFilter === "all"
        ? membersList
        : membersList.filter((m) => {
            if (statusFilter === "completed") return m.completedTodayTasks.length > 0;
            if (statusFilter === "in_progress") return m.activeTasks.length > 0;
            if (statusFilter === "in_review") return m.tasks.some((t) => t.status === "In Review");
            if (statusFilter === "to_do") return m.upcomingTasks.length > 0;
            if (statusFilter === "overdue") return m.overdueTasks.length > 0;
            return true;
          });

      const totalProjectTasks = filteredMembersList.reduce((sum, m) => sum + m.tasks.length, 0);
      const activeWorkingMembersCount = filteredMembersList.filter((m) => m.activeTasks.length > 0 && !m.isOnLeave).length;
      const totalPlannedHours = Math.round(filteredMembersList.reduce((sum, m) => sum + m.totalPlannedHours, 0) * 100) / 100;

      return {
        projectName: g.projectName,
        clientName: g.clientName,
        members: filteredMembersList,
        totalProjectTasks,
        activeTasksCount: activeWorkingMembersCount,
        totalPlannedHours,
      };
    });

    // Omit project cards that have 0 matching members/tasks when filtering
    let filteredByStatus = result.filter((g) => g.members.length > 0 && g.totalProjectTasks > 0);

    if (projectFilter !== "all") {
      filteredByStatus = filteredByStatus.filter((g) => g.projectName.toLowerCase().includes(projectFilter.toLowerCase()));
    }

    return filteredByStatus.sort((a, b) => {
      if (a.projectName === "Unassigned / General") return 1;
      if (b.projectName === "Unassigned / General") return -1;
      return a.projectName.localeCompare(b.projectName);
    });
  }, [filteredMembers, projectFilter, statusFilter, showActiveOnly, projects, todayStr, activeLeavesToday]);

  // Global KPI Summary Metrics
  const kpis = useMemo(() => {
    const totalTasksCount = tasks.length + olderCompletedCount;
    const completedTodayTasks = tasks.filter((t) => isTaskCompletedToday(t, todayStr));
    const completedTodayCount = completedTodayTasks.length;
    const rawCompletedTodayHoursTotal = completedTodayTasks.reduce(
      (sum, t) => sum + Number(t.actual_hours || t.planned_hours || 0),
      0,
    );
    const completedTodayHoursTotal = Math.round(rawCompletedTodayHoursTotal * 100) / 100;

    const inProgressCount = tasks.filter((t) => t.status === "In Progress").length;
    const inProgressPct = totalTasksCount > 0 ? Math.round((inProgressCount / totalTasksCount) * 100) : 0;

    const inReviewTasksAll = tasks.filter((t) => t.status === "In Review");
    const inReviewCount = inReviewTasksAll.length;
    const inReviewAgingCount = inReviewTasksAll.filter((t) => isReviewAging(reviewSubmittedAt(t))).length;

    const toDoCount = tasks.filter((t) => t.status === "To Do" || (t.status as string) === "Pending").length;
    const toDoPct = totalTasksCount > 0 ? Math.round((toDoCount / totalTasksCount) * 100) : 0;

    const overdueCount = tasks.filter((t) => {
      if (t.status === "Completed") return false;
      if (!t.due_date) return false;
      const due = formatToDateStr(t.due_date) || t.due_date.slice(0, 10);
      return due < todayStr;
    }).length;
    const overduePct = totalTasksCount > 0 ? Math.round((overdueCount / totalTasksCount) * 100) : 0;

    const totalMembersCount = activeProfiles.length;
    const lowQueueCount = memberData.filter((m) => m.isLowQueue).length;

    return {
      totalTasksCount,
      completedTodayCount,
      completedTodayHoursTotal,
      inProgressCount,
      inProgressPct,
      inReviewCount,
      inReviewAgingCount,
      toDoCount,
      toDoPct,
      overdueCount,
      overduePct,
      totalMembersCount,
      lowQueueCount,
    };
  }, [tasks, olderCompletedCount, activeProfiles, memberData, todayStr]);

  // Load the full completed history of the member whose dialog is open (always refreshed on open).
  const historyMemberId = completedTodayModalItem?.member.id;
  useEffect(() => {
    if (!historyMemberId) return;
    let cancelled = false;
    void fetchOlderCompleted(windowCutoff(), toLocalISO(new Date()), historyMemberId)
      .then((rows) => {
        if (!cancelled) setOlderByMember((prev) => ({ ...prev, [historyMemberId]: rows as Task[] }));
      })
      .catch((err) => console.error("Failed to load completed history:", err));
    return () => {
      cancelled = true;
    };
  }, [historyMemberId]);

  const toggleExpandHistory = (memberId: string) => {
    setExpandedHistoryMemberIds((prev) => ({
      ...prev,
      [memberId]: !prev[memberId],
    }));
  };

  const handleAssignTask = (memberId?: string | null, projectName?: string | null) => {
    setSelectedAssignMemberId(memberId ?? null);
    setSelectedPresetProjectName(projectName ?? null);
    setEditingTask(null);
    setTaskDialogOpen(true);
  };

  const handleEditTask = (task: Task) => {
    setEditingTask(task);
    setSelectedAssignMemberId(task.assigned_to);
    setTaskDialogOpen(true);
  };

  const handleQuickStatusChange = async (task: Task, newStatus: TaskStatus) => {
    if (!user) return;
    try {
      await tasksService.setStatus(task, newStatus, user.id);
      toast.success(`${task.task_code || "Task"} updated to ${newStatus}`);
      refresh.schedule(["capacity-tasks"]);
      if (activeTaskModalItem) {
        setActiveTaskModalItem({
          ...activeTaskModalItem,
          task: { ...activeTaskModalItem.task, status: newStatus },
        });
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to update task status");
    }
  };

  const resetFilters = () => {
    setSearch("");
    setTeamFilter("all");
    setProjectFilter("all");
    setStatusFilter("all");
    setAvailabilityFilter("all");
  };

  // Project sections shown by all three views. Members with no matching task get their own
  // section, so free people don't disappear from the page.
  type SectionMember = (typeof projectGroupedData)[number]["members"][number];
  const IDLE_SECTION = "No current tasks";
  const listedIds = new Set(projectGroupedData.flatMap((g) => g.members.map((m) => m.profile.id)));
  const idleMembers = projectFilter === "all" && statusFilter === "all" ? filteredMembers.filter((i) => !listedIds.has(i.profile.id)) : [];
  const projectSections: (typeof projectGroupedData)[number][] = idleMembers.length
    ? [
        ...projectGroupedData,
        {
          projectName: IDLE_SECTION,
          clientName: "Free to assign",
          totalProjectTasks: 0,
          totalPlannedHours: 0,
          activeTasksCount: 0,
          members: idleMembers.map(
            (i) =>
              ({
                profile: i.profile,
                title: i.title,
                teamName: i.teamName,
                tasks: [],
                activeTasks: [],
                upcomingTasks: [],
                completedTodayTasks: [],
                overdueTasks: [],
                totalPlannedHours: 0,
                totalActualHours: 0,
                activeLeave: i.activeLeave,
                isOnLeave: i.isOnLeave,
                isWfh: i.isWfh,
              }) as unknown as SectionMember,
          ),
        },
      ]
    : projectGroupedData;

  // Members in Cards or Grid view: one section with everyone once, drawn by the same code as the
  // project sections. (Members in Table view is MemberTodayList.)
  const ALL_MEMBERS_SECTION = "All members";
  const inProjectFilter = useCallback((t: Task) => projectFilter === "all" || (t.project_name ?? "").toLowerCase().includes(projectFilter.toLowerCase()), [projectFilter]);
  const memberSection = (): typeof projectSections => {
    if (!filteredMembers.length) return [];
    const members = [...filteredMembers].sort((a, b) => Number(a.isOnLeave) - Number(b.isOnLeave)).map((i) => {
      const today = new Set(i.day.tasks.map((d) => d.task.id));
      const own = i.memberTasks.filter(inProjectFilter);
      return {
        profile: i.profile,
        title: i.title,
        teamName: i.teamName,
        tasks: own,
        activeTasks: i.isOnLeave ? [] : i.activeTasks.filter(inProjectFilter),
        // Today's work first, so "Next" is the next task of the day.
        upcomingTasks: i.upcomingTasks.filter(inProjectFilter).sort((a, b) => Number(today.has(b.id)) - Number(today.has(a.id))),
        completedTodayTasks: i.completedTodayTasks.filter(inProjectFilter),
        overdueTasks: i.overdueTasks.filter(inProjectFilter),
        totalPlannedHours: 0,
        totalActualHours: 0,
        activeLeave: i.activeLeave,
        isOnLeave: i.isOnLeave,
        isWfh: i.isWfh,
      } as unknown as SectionMember;
    });
    return [{ projectName: ALL_MEMBERS_SECTION, clientName: "", totalProjectTasks: 0, totalPlannedHours: 0, activeTasksCount: 0, members }];
  };
  const sections = groupBy === "member" ? (viewMode === "table" ? [] : memberSection()) : projectSections;
  /** The project to preselect when assigning from a section. */
  const sectionProject = (name: string) =>
    name === IDLE_SECTION ? undefined : name === ALL_MEMBERS_SECTION ? (projectFilter === "all" ? undefined : projectFilter) : name;

  const infoFor = (id: string) => memberData.find((md) => md.profile.id === id);

  const loadPill = (id: string) => {
    const info = infoFor(id);
    return info ? <LoadPill status={info.day.status} /> : null;
  };
  const loadBar = (id: string) => {
    const info = infoFor(id);
    return info ? <LoadBar day={info.day} /> : null;
  };

  const projectColumns = (projectName: string): CapacityGridColumn<SectionMember>[] => [
    {
      key: "member",
      header: "Member",
      flex: 1.6,
      minWidth: 150,
      pinned: "left",
      sortValue: (m) => m.profile.display_name.toLowerCase(),
      render: (m) => (
        <button type="button" onClick={() => setInspectMemberId(m.profile.id)} className="flex w-full min-w-0 cursor-pointer items-center gap-2 text-left">
          <Avatar className="h-6 w-6 shrink-0">
            {m.profile.avatar_url ? (
              <AvatarImage src={m.profile.avatar_url} alt={m.profile.display_name} />
            ) : (
              <AvatarFallback className="bg-accent text-[10px] font-semibold text-muted-foreground">{m.profile.display_name.slice(0, 2).toUpperCase()}</AvatarFallback>
            )}
          </Avatar>
          <span className="truncate text-[13px] font-medium text-foreground" title={m.profile.display_name}>{m.profile.display_name}</span>
          {m.isWfh && !m.isOnLeave && <span className="shrink-0 text-[10px] text-muted-foreground">WFH</span>}
        </button>
      ),
    },
    {
      key: "current",
      header: statusFilter === "completed" ? "Completed Today" : statusFilter === "to_do" ? "Queued To Do" : statusFilter === "overdue" ? "Overdue Work" : "Current Work",
      flex: 2.6,
      minWidth: 180,
      sortValue: (m) => m.activeTasks.length,
      render: (m) => {
        const list = statusFilter === "completed" ? m.completedTodayTasks : statusFilter === "to_do" ? m.upcomingTasks : statusFilter === "overdue" ? m.overdueTasks : m.activeTasks;
        if (!list.length) {
          if (m.isOnLeave) return <span className="text-muted-foreground">On leave</span>;
          return (
            <span className="flex items-center gap-2 text-muted-foreground">
              —
              <button type="button" onClick={() => handleAssignTask(m.profile.id, sectionProject(projectName))} className="cursor-pointer hover:text-foreground">
                + Assign
              </button>
            </span>
          );
        }
        return (
          <div className="min-w-0 space-y-1">
            {list.slice(0, 2).map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.task_name}
                onClick={() => (t.status === "In Progress" ? setActiveTaskModalItem({ task: t, member: m.profile }) : setInspectTaskItem({ task: t, profile: m.profile }))}
                className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 text-left text-[13px] text-foreground hover:underline"
              >
                {t.status === "In Progress" && (
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", t.started_at ? "bg-emerald-400" : "border border-muted-foreground")} title={t.started_at ? "Timer on" : "Timer paused"} />
                )}
                <span className="truncate">{t.task_name || t.task_code}</span>
                {groupBy === "member" && <span className="max-w-[40%] shrink-0 truncate text-[11px] text-muted-foreground">{t.project_name?.trim() || "No project"}</span>}
              </button>
            ))}
            {list.length > 2 && (
              <button type="button" onClick={() => setInspectMemberId(m.profile.id)} className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
                +{list.length - 2} more
              </button>
            )}
          </div>
        );
      },
    },
    {
      key: "upcoming",
      header: "Upcoming Work",
      flex: 2,
      minWidth: 140,
      sortValue: (m) => m.upcomingTasks.length,
      render: (m) =>
        m.upcomingTasks.length ? (
          <button type="button" onClick={() => setUpcomingTasksModalItem({ member: m.profile, tasks: m.upcomingTasks })} className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 text-left text-muted-foreground hover:text-foreground">
            <span className="truncate text-[13px]" title={m.upcomingTasks[0].task_name}>{m.upcomingTasks[0].task_name}</span>
            {m.upcomingTasks.length > 1 && <span className="shrink-0 text-[11px] tabular-nums">+{m.upcomingTasks.length - 1}</span>}
          </button>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: "capacity", header: "Today's load", flex: 1.3, minWidth: 110, sortValue: (m) => infoFor(m.profile.id)?.capacityPct ?? 0, render: (m) => loadBar(m.profile.id) },
    {
      key: "overdue",
      header: "Overdue",
      flex: 0.6,
      minWidth: 60,
      sortValue: (m) => m.overdueTasks.length,
      render: (m) => <span className={cn("tabular-nums", m.overdueTasks.length ? "font-medium text-rose-400" : "text-muted-foreground")}>{m.overdueTasks.length}</span>,
    },
    {
      key: "availability",
      header: "Availability",
      flex: 1.3,
      minWidth: 120,
      sortValue: (m) => infoFor(m.profile.id)?.capacityStatus ?? "",
      render: (m) => loadPill(m.profile.id),
    },
    // The sortable Grid view also carries today's completed work and skills
    {
      key: "done",
      header: "Done & History",
      flex: 1,
      minWidth: 120,
      hidden: viewMode !== "grid",
      sortValue: (m) => Number(infoFor(m.profile.id)?.completedTodayHours || 0),
      render: (m) => {
        const info = infoFor(m.profile.id);
        return (
          <button
            type="button"
            onClick={() => setCompletedTodayModalItem({ member: m.profile, tasks: info?.completedTodayTasks || [], totalHours: Math.round(Number(info?.completedTodayHours || 0) * 10) / 10 })}
            className="cursor-pointer text-muted-foreground hover:text-foreground"
            title="View completed tasks and history"
          >
            {Math.round(Number(info?.completedTodayHours || 0) * 10) / 10}h · {info?.completedTodayTasks.length ?? 0} done
          </button>
        );
      },
    },
    {
      key: "projects",
      header: "Projects",
      flex: 1,
      minWidth: 110,
      hidden: viewMode !== "grid",
      render: (m) => {
        const info = infoFor(m.profile.id);
        return info ? renderProjectsCell(info) : null;
      },
    },
  ];

  const renderProjectsCell = (item: (typeof memberData)[number]) => {
    const p = item.profile;
    void p;
    return (
      <>
                          <div className="flex flex-wrap items-center gap-1">
                            {item.skills.slice(0, 2).map((sk, idx) => (
                              <Badge
                                key={idx}
                                variant="secondary"
                                className="text-[9px] px-1.5 py-0.2 bg-muted/50 text-muted-foreground border border-border/50 truncate max-w-[100px]"
                              >
                                {sk}
                              </Badge>
                            ))}
                            {item.skills.length > 2 && (
                              <span className="text-[9px] text-muted-foreground font-mono self-center shrink-0">
                                +{item.skills.length - 2}
                              </span>
                            )}
                          </div>
      </>
    );
  };


  return (
    <div className="min-h-full bg-background text-foreground p-3.5 pb-24 sm:p-5 md:pb-5 space-y-4 font-sans overflow-x-hidden">
      <h1 className="sr-only">Team Capacity & Workload Dashboard</h1>

      {/* Top Metric KPI Cards Bar (Clean, Minimal, Neutral) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-px overflow-hidden rounded-lg border border-border bg-border">
        {/* Card 1: Total Tasks */}
        <div
          onClick={() => {
            setStatusFilter("all");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            statusFilter === "all" ? "bg-accent hover:bg-accent" : ""
          )}
          title="Click to reset filters and view all tasks"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Total Tasks</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.totalTasksCount}</div>
        </div>

        {/* Card 2: Completed Today */}
        <div
          onClick={() => {
            setStatusFilter(statusFilter === "completed" ? "all" : "completed");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            statusFilter === "completed" ? "bg-accent hover:bg-accent" : ""
          )}
          title="Click to filter members who completed tasks today"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span className="whitespace-nowrap tracking-tight">Completed Today</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.completedTodayCount}</div>
        </div>

        {/* Card 3: In Progress */}
        <div
          onClick={() => {
            setStatusFilter(statusFilter === "in_progress" ? "all" : "in_progress");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            statusFilter === "in_progress" ? "bg-accent hover:bg-accent" : ""
          )}
          title="Click to filter members with tasks in progress"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>In Progress</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.inProgressCount}</div>
        </div>

        {/* Card: In Review (tasks waiting on their reviewers) */}
        <div
          onClick={() => {
            setStatusFilter(statusFilter === "in_review" ? "all" : "in_review");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            statusFilter === "in_review" ? "bg-accent hover:bg-accent" : ""
          )}
          title="Click to see every task waiting for review, with reviewer status and approve / request-changes actions"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>In Review</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.inReviewCount}</div>
          {kpis.inReviewAgingCount > 0 && <div className="text-[11px] font-medium text-amber-400">{kpis.inReviewAgingCount} waiting over 24h</div>}
        </div>

        {/* Card 4: To Do */}
        <div
          onClick={() => {
            setStatusFilter(statusFilter === "to_do" ? "all" : "to_do");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            statusFilter === "to_do" ? "bg-accent hover:bg-accent" : ""
          )}
          title="Click to filter members with queued To Do tasks"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>To Do</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.toDoCount}</div>
        </div>

        {/* Card 5: Overdue */}
        <div
          onClick={() => {
            setStatusFilter(statusFilter === "overdue" ? "all" : "overdue");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            statusFilter === "overdue" ? "bg-accent hover:bg-accent" : ""
          )}
          title="Click to filter members with overdue tasks"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Overdue</span>
          </div>
          <div className={cn("text-lg font-medium tabular-nums tracking-tight", kpis.overdueCount > 0 ? "text-rose-400" : "text-foreground")}>{kpis.overdueCount}</div>
        </div>

        {/* Card 6: Low Backlog (<16h) */}
        <div
          onClick={() => {
            setAvailabilityFilter(availabilityFilter === "low_queue" ? "all" : "low_queue");
            setCurrentPage(1);
          }}
          className={cn(
            "bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary",
            availabilityFilter === "low_queue" ? "bg-raised" : ""
          )}
          title="Click to filter members with less than 16 hours of queued work (<2 days)"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Low Queue</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.lowQueueCount}</div>
        </div>

        {/* Card 7: Total Members */}
        <div
          onClick={() => {
            setSearch("");
            setTeamFilter("all");
            setProjectFilter("all");
            setStatusFilter("all");
            setAvailabilityFilter("all");
            setCurrentPage(1);
          }}
          className="bg-card px-3 py-2 cursor-pointer transition-colors hover:bg-secondary"
          title="Click to view all active members"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Total Members</span>
          </div>
          <div className="text-lg font-medium text-foreground tabular-nums tracking-tight">{kpis.totalMembersCount}</div>
        </div>
      </div>

      {/* View switch and page actions: the same place in every view */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Members (today) or projects */}
        <div role="group" aria-label="Group by" className="flex items-center gap-1 bg-muted/40 border border-border p-1 rounded-md h-8 shrink-0">
          {([["member", "Members", Users], ["project", "Projects", Briefcase], ["log", "Logged hours", Clock]] as const).map(([value, label, Icon]) => (
            <Button
              key={value}
              size="sm"
              variant={groupBy === value ? "secondary" : "ghost"}
              aria-pressed={groupBy === value}
              onClick={() => setGroupBy(value)}
              className={cn(
                "h-6 text-xs px-2.5 gap-1.5 font-medium rounded-xs transition-colors",
                groupBy === value
                  ? "bg-accent text-foreground font-semibold border border-border/80 shadow-none"
                  : "text-muted-foreground hover:bg-transparent hover:text-foreground"
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </Button>
          ))}
        </div>

        {/* View: the same three for members and projects */}
        {groupBy !== "log" && <div role="group" aria-label="View" className="flex items-center gap-1 bg-muted/40 border border-border p-1 rounded-md h-8 shrink-0">
          <Button
            size="sm"
            variant={viewMode === "table" ? "secondary" : "ghost"}
            onClick={() => setViewMode("table")}
            aria-pressed={viewMode === "table"}
            className={cn(
              "h-6 text-xs px-2 gap-1.5 font-medium rounded-xs transition-colors",
              viewMode === "table"
                ? "bg-accent text-foreground font-semibold border border-border/80 shadow-none"
                : "text-muted-foreground hover:bg-transparent hover:text-foreground"
            )}
          >
            <Table className="h-3.5 w-3.5" /> Table
          </Button>
          <Button
            size="sm"
            variant={viewMode === "card" ? "secondary" : "ghost"}
            onClick={() => setViewMode("card")}
            aria-pressed={viewMode === "card"}
            className={cn(
              "h-6 text-xs px-2 gap-1.5 font-medium rounded-xs transition-colors",
              viewMode === "card"
                ? "bg-accent text-foreground font-semibold border border-border/80 shadow-none"
                : "text-muted-foreground hover:bg-transparent hover:text-foreground"
            )}
          >
            <Grid className="h-3.5 w-3.5" /> Cards
          </Button>
          <Button
            size="sm"
            variant={viewMode === "grid" ? "secondary" : "ghost"}
            onClick={() => setViewMode("grid")}
            aria-pressed={viewMode === "grid"}
            className={cn(
              "h-6 text-xs px-2 gap-1.5 font-medium rounded-xs transition-colors",
              viewMode === "grid"
                ? "bg-accent text-foreground font-semibold border border-border/80 shadow-none"
                : "text-muted-foreground hover:bg-transparent hover:text-foreground"
            )}
          >
            <Rows3 className="h-3.5 w-3.5" /> Grid
          </Button>
        </div>}

        <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1.5 px-3 font-medium border-border bg-card text-foreground hover:bg-accent"
          >
            <Link to="/exports" title="Export to Excel or CSV">
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" /> Export Report
            </Link>
          </Button>
          <Button
            size="sm"
            onClick={() => handleAssignTask(user?.id ?? "")}
            className="h-8 text-xs font-semibold gap-1.5 shadow-none px-3 bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" /> Assign Work
          </Button>
        </div>
      </div>

      {/* Filter Toolbar: one row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-44 sm:flex-1">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Filter members..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            className="h-8 pl-8 text-xs bg-input/40 border-border text-foreground placeholder:text-muted-foreground/60 focus-visible:ring-1 focus-visible:ring-primary rounded-md"
          />
        </div>
          <Select
            value={projectFilter}
            onValueChange={(val) => {
              setProjectFilter(val);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-36 text-xs bg-input/40 border-border text-foreground rounded-md shrink-0">
              <SelectValue placeholder="All Projects" />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-xs text-popover-foreground z-[9999] max-h-60 overflow-y-auto">
              <SelectItem value="all">All Projects</SelectItem>
              {allProjectsList.map((projName) => (
                <SelectItem key={projName} value={projName}>
                  {projName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={availabilityFilter}
            onValueChange={(val) => {
              setAvailabilityFilter(val);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-36 text-xs bg-input/40 border-border text-foreground rounded-md shrink-0">
              <SelectValue placeholder="All Availability" />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-xs text-popover-foreground z-[9999]">
              <SelectItem value="all">All Availability</SelectItem>
              {Object.entries(LOAD_STATUS_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
              <SelectItem value="low_queue">⚡ Low Backlog (&lt; 16h)</SelectItem>
            </SelectContent>
          </Select>

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-xs border-border bg-card text-muted-foreground hover:text-foreground">
              <Filter className="h-3.5 w-3.5" /> More
              {(teamFilter !== "all" || statusFilter !== "all") && <span className="h-1.5 w-1.5 rounded-full bg-foreground" />}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-2.5 border-border bg-popover p-3 text-xs text-popover-foreground z-[999]">
          <Select
            value={teamFilter}
            onValueChange={(val) => {
              setTeamFilter(val);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs bg-input/40 border-border text-foreground rounded-md shrink-0">
              <SelectValue placeholder="All Teams" />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-xs text-popover-foreground z-[9999]">
              <SelectItem value="all">All Teams</SelectItem>
              {teams.map((tm) => (
                <SelectItem key={tm.id} value={tm.name}>
                  {tm.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={statusFilter}
            onValueChange={(val) => {
              setStatusFilter(val);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs bg-input/40 border-border text-foreground rounded-md shrink-0">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border text-xs text-popover-foreground z-[9999]">
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="completed">Completed Today</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="in_review">In Review</SelectItem>
              <SelectItem value="to_do">To Do</SelectItem>
              <SelectItem value="overdue">Overdue</SelectItem>
              <SelectItem value="low_queue">⚡ Low Backlog (&lt;16h)</SelectItem>
            </SelectContent>
          </Select>
            <div className="flex items-center gap-2">
              <Switch
                id="active-work-switch"
                checked={showActiveOnly}
                onCheckedChange={(checked) => {
                  setShowActiveOnly(checked);
                  setCurrentPage(1);
                }}
                className="scale-90"
              />
              <label htmlFor="active-work-switch" className="cursor-pointer select-none text-xs text-foreground">
                Show Active Work Only
              </label>
            </div>
            <div className="space-y-1.5 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              <div className="text-xs font-semibold text-foreground">How today's load works</div>
              <p>Hours logged today plus the work left for today, divided by {rules.dailyHours}h ({rules.dailyHours / 2}h on a half day).</p>
              <p>A task over several days is split across its working days. {rules.countLateUnstarted ? "Late tasks count in full." : "Late tasks that nobody started are shown separately."} Blocked, on hold and in review tasks do not count.</p>
              <p>
                <span className="text-foreground">Available</span> below {rules.fullFromPct}% · <span className="text-foreground">Full</span> from {rules.fullFromPct}% · <span className="text-foreground">Overloaded</span> above {rules.overloadedAbovePct}%
              </p>
              <Link to="/settings/operations" className="inline-block text-foreground underline underline-offset-2">Change these rules</Link>
            </div>
          </PopoverContent>
        </Popover>

        {(search || teamFilter !== "all" || projectFilter !== "all" || statusFilter !== "all" || availabilityFilter !== "all") && (
          <Button variant="ghost" size="sm" onClick={resetFilters} className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground" title="Reset all filters">
            Clear
          </Button>
        )}
      </div>

      {/* Active Filter Notice Banner for ALL Filters */}
      {isFilterActive && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-2 font-medium min-w-0">
            <span>Active filter:</span>
            <span className="text-foreground/90 truncate">{filterSummaryText}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-[11px] font-semibold opacity-90">
              {filteredMembers.length} member{filteredMembers.length === 1 ? "" : "s"} shown
            </span>
          </div>
        </div>
      )}

      {/* IN REVIEW QUEUE: every task waiting for review in the current filters */}
      {statusFilter === "in_review" && (
        <TeamReviewQueue
          tasks={filteredMembers
            .flatMap((m) => m.inReviewTasks)
            .filter(
              (t) =>
                projectFilter === "all" ||
                (t.project_name ?? "").toLowerCase().includes(projectFilter.toLowerCase()),
            )}
          profiles={profiles}
          userId={user?.id ?? ""}
          isManager={isManager}
          onChanged={() => refresh.schedule(["capacity-tasks"])}
          onOpenTask={(task) =>
            setInspectTaskItem({ task, profile: profiles.find((pr) => pr.id === task.assigned_to) })
          }
        />
      )}

      {/* MEMBERS, table view: what everyone is doing today */}
      {statusFilter !== "in_review" && groupBy === "member" && viewMode === "table" && (
        <MemberTodayList
          rows={filteredMembers.map((m) => ({
            profile: m.profile,
            day: m.day,
            isWfh: m.isWfh,
            isHalfDay: m.isHalfDay,
            listed: ({ completed: m.completedTodayTasks, in_progress: m.activeTasks, to_do: m.upcomingTasks, overdue: m.overdueTasks } as Record<string, Task[]>)[statusFilter],
          }))}
          projectFilter={projectFilter === "all" ? undefined : projectFilter}
          onOpenMember={setInspectMemberId}
          onOpenTask={(task, profile) =>
            task.status === "In Progress" ? setActiveTaskModalItem({ task, member: profile }) : setInspectTaskItem({ task, profile })
          }
          onAssign={(id) => handleAssignTask(id, projectFilter === "all" ? undefined : projectFilter)}
        />
      )}

      {/* LOGGED HOURS: a calendar of hours per person per day, from the timer or typed in */}
      {statusFilter !== "in_review" && groupBy === "log" && (
        <MemberLogCalendar
          members={filteredMembers.map((m) => m.profile)}
          tasks={tasks}
          ctx={loadCtx}
          include={inProjectFilter}
          onOpenMember={setInspectMemberId}
          onOpenTask={(task, profile) => setInspectTaskItem({ task, profile })}
        />
      )}

      {/* PROJECT SECTIONS (all views), and MEMBERS as cards or grid */}
      {statusFilter !== "in_review" && (groupBy === "project" || viewMode !== "table") && (
        <div>
          {sections.length > 0 ? (
            <div className="space-y-3">
              {sections.map((group) => {
                const isIdle = group.projectName === IDLE_SECTION;
                // Sort members so working members (In Progress) ALWAYS appear at the top!
                const sortedMembers = [...group.members].sort((a, b) => {
                  const aActive = a.activeTasks.length > 0 ? 1 : 0;
                  const bActive = b.activeTasks.length > 0 ? 1 : 0;
                  return bActive - aActive;
                });

                const collapsed = collapsedProjects.has(group.projectName);
                // Average of the members' daily load, as shown on their cards
                const load = sortedMembers.length
                  ? Math.round(
                      sortedMembers.reduce((sum, m) => sum + Math.min(100, memberData.find((md) => md.profile.id === m.profile.id)?.capacityPct ?? 0), 0) /
                        sortedMembers.length,
                    )
                  : 0;

                return (
                  <Card
                    key={group.projectName}
                    className="bg-card/50 border border-border rounded-lg overflow-hidden"
                  >
                    {/* Project Card Header */}
                    <div>
                      {group.projectName !== ALL_MEMBERS_SECTION && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-raised px-3 py-2 md:px-4">
                        <div className="min-w-0 flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                          <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-foreground">
                            <button
                              type="button"
                              onClick={() => toggleProject(group.projectName)}
                              aria-expanded={!collapsed}
                              aria-label={`${collapsed ? "Expand" : "Collapse"} ${group.projectName}`}
                              className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", collapsed && "-rotate-90")} />
                            </button>
                            <Briefcase className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span className="truncate" title={group.projectName}>{group.projectName}</span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="truncate">{group.clientName || "Internal Client"}</span>
                            <span className="tabular-nums whitespace-nowrap">
                              {group.members.length} {group.members.length === 1 ? "member" : "members"}
                              {!isIdle && ` · ${group.totalProjectTasks} tasks · ${group.totalPlannedHours}h planned`}
                            </span>
                            {group.activeTasksCount > 0 && <span className="whitespace-nowrap tabular-nums">{group.activeTasksCount} active</span>}
                          </div>
                        </div>

                        <div className="hidden items-center gap-2 lg:flex" title="Average daily load of these members">
                          <div className="h-1 w-32 overflow-hidden rounded-full bg-border">
                            <div className="h-full rounded-full bg-muted-foreground" style={{ width: `${load}%` }} />
                          </div>
                          <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{load}%</span>
                        </div>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleAssignTask(null, isIdle ? undefined : group.projectName)}
                          className="hidden sm:inline-flex h-7 gap-1 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          <Plus className="h-3.5 w-3.5" /> Assign Task
                        </Button>

                        {/* Quick Menu Popover */}
                        {!isIdle && <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground shrink-0">
                              <MoreVertical className="h-3.5 w-3.5" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="w-48 p-1 bg-popover border-border text-xs z-[9999]">
                            <button
                              type="button"
                              onClick={() => handleAssignTask(null, group.projectName)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-accent rounded-sm font-medium text-foreground flex items-center gap-2 transition-colors"
                            >
                              <Plus className="h-3.5 w-3.5 text-blue-400" /> Assign Task Here
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectProjectModalItem(group)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-accent rounded-sm font-medium text-foreground flex items-center gap-2 transition-colors"
                            >
                              <Eye className="h-3.5 w-3.5 text-muted-foreground" /> View Full Details
                            </button>
                          </PopoverContent>
                        </Popover>}
                      </div>}

                      {/* Active Members & Work Status List inside Card */}
                      <div className={cn(collapsed && "hidden")}>
                        {viewMode !== "card" ? (
                          <div className="overflow-x-auto">
                            <CapacityGrid rows={sortedMembers} columns={projectColumns(group.projectName)} getRowKey={(m) => m.profile.id} />
                          </div>
                        ) : sortedMembers.length > 0 ? (
                          <div className="grid grid-cols-1 gap-2 p-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {sortedMembers.map((m) => {
                              const p = m.profile;
                              const liveTask = m.activeTasks[0]; // ONLY In Progress task!
                              const queuedTask = m.upcomingTasks[0];
                              const memberInfo = memberData.find((md) => md.profile.id === p.id);
                              const isOnLeave = !!memberInfo?.isOnLeave;
                              const isWfh = !!memberInfo?.isWfh;
                              const isWorkingNow = !!liveTask && !isOnLeave;
                              const isFree = memberInfo?.capacityStatus === "free" && !isWorkingNow && !isOnLeave;

                              return (
                                <div
                                  key={p.id}
                                  className={cn(
                                    "flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 text-[13px] transition-colors hover:bg-raised",
                                    isOnLeave && "opacity-70"
                                  )}
                                >
                                  {/* Header: avatar and name, availability below */}
                                  <div className="flex min-w-0 flex-col items-start gap-2">
                                    <button type="button" onClick={() => setInspectMemberId(p.id)} className="flex min-w-0 max-w-full cursor-pointer items-center gap-2 text-left">
                                      <Avatar className="h-5 w-5 shrink-0">
                                        {p.avatar_url ? (
                                          <AvatarImage src={p.avatar_url} alt={p.display_name} />
                                        ) : (
                                          <AvatarFallback className="bg-accent text-muted-foreground text-[9px] font-semibold">
                                            {p.display_name.slice(0, 2).toUpperCase()}
                                          </AvatarFallback>
                                        )}
                                      </Avatar>
                                      <span className="truncate text-[13px] font-medium text-foreground" title={p.display_name}>{p.display_name}</span>
                                    </button>
                                    <div className="flex min-w-0 max-w-full items-center gap-1.5">
                                      {isWfh && !isOnLeave && <span className="text-[10px] text-muted-foreground">WFH</span>}
                                      {loadPill(p.id)}
                                      {memberInfo?.isHalfDay && <span className="text-[10px] text-muted-foreground">Half day</span>}
                                    </div>
                                  </div>

                                  {/* Task Details - Explicitly label Task Status */}
                                  {statusFilter === "completed" ? (
                                    <div className="space-y-1.5 p-2 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-xs">
                                      <div className="text-[10px] font-semibold text-emerald-400 normal-case flex items-center justify-between">
                                        <span className="flex items-center gap-1">
                                          <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Completed Today ({m.completedTodayTasks.length}):
                                        </span>
                                        <span className="font-mono text-[10px] text-emerald-400 font-semibold">
                                          {Math.round(m.completedTodayTasks.reduce((s, ct) => s + Number(ct.actual_hours || ct.planned_hours || 0), 0) * 10) / 10}h
                                        </span>
                                      </div>
                                      {m.completedTodayTasks.length > 0 ? (
                                        <div className="space-y-1 pt-0.5 max-h-40 overflow-y-auto">
                                          {m.completedTodayTasks.map((ct) => (
                                            <div
                                              key={ct.id}
                                              onClick={() => setInspectTaskItem({ task: ct, profile: p })}
                                              className="p-1.5 rounded bg-background/80 hover:bg-background border border-emerald-500/20 cursor-pointer transition-colors flex items-center justify-between gap-2 text-xs group/ct"
                                            >
                                              <span className="truncate text-foreground font-medium group-hover/ct:text-emerald-400 transition-colors" title={ct.task_name}>
                                                ✓ {ct.task_name}
                                              </span>
                                              <span className="font-mono text-[10px] text-emerald-400 shrink-0 font-semibold">
                                                {ct.actual_hours || ct.planned_hours || 0}h
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-[11px] text-muted-foreground/70 italic block">No tasks completed today</span>
                                      )}
                                    </div>
                                  ) : statusFilter === "to_do" ? (
                                    <div className="space-y-1.5 p-2 rounded-md bg-amber-500/10 border border-amber-500/30 text-xs">
                                      <div className="text-[10px] font-semibold text-amber-400 normal-case flex items-center justify-between">
                                        <span className="flex items-center gap-1">
                                          <Clock className="h-3 w-3 text-amber-400" /> Queued To Do ({m.upcomingTasks.length}):
                                        </span>
                                        <span className="font-mono text-[10px] text-amber-400 font-semibold">
                                          {Math.round(m.upcomingTasks.reduce((s, ut) => s + Number(ut.planned_hours || 0), 0) * 10) / 10}h
                                        </span>
                                      </div>
                                      {m.upcomingTasks.length > 0 ? (
                                        <div className="space-y-1 pt-0.5 max-h-40 overflow-y-auto">
                                          {m.upcomingTasks.map((td) => (
                                            <div
                                              key={td.id}
                                              onClick={() => setInspectTaskItem({ task: td, profile: p })}
                                              className="p-1.5 rounded bg-background/80 hover:bg-background border border-amber-500/20 cursor-pointer transition-colors flex items-center justify-between gap-2 text-xs group/td"
                                            >
                                              <span className="truncate text-foreground font-medium group-hover/td:text-amber-400 transition-colors" title={td.task_name}>
                                                • {td.task_name}
                                              </span>
                                              <span className="font-mono text-[10px] text-amber-400 shrink-0 font-semibold">
                                                {td.planned_hours || 0}h
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-[11px] text-muted-foreground/70 italic block">No queued tasks</span>
                                      )}
                                    </div>
                                  ) : statusFilter === "overdue" ? (
                                    <div className="space-y-1.5 p-2 rounded-md bg-rose-500/10 border border-rose-500/30 text-xs">
                                      <div className="text-[10px] font-semibold text-rose-400 normal-case flex items-center justify-between">
                                        <span className="flex items-center gap-1">
                                          <AlertOctagon className="h-3 w-3 text-rose-400" /> Overdue Tasks ({m.overdueTasks.length}):
                                        </span>
                                      </div>
                                      {m.overdueTasks.length > 0 ? (
                                        <div className="space-y-1 pt-0.5 max-h-40 overflow-y-auto">
                                          {m.overdueTasks.map((od) => (
                                            <div
                                              key={od.id}
                                              onClick={() => setInspectTaskItem({ task: od, profile: p })}
                                              className="p-1.5 rounded bg-background/80 hover:bg-background border border-rose-500/20 cursor-pointer transition-colors flex items-center justify-between gap-2 text-xs group/od"
                                            >
                                              <span className="truncate text-foreground font-medium group-hover/od:text-rose-400 transition-colors" title={od.task_name}>
                                                ⚠️ {od.task_name}
                                              </span>
                                              <span className="font-mono text-[10px] text-rose-400 shrink-0 font-semibold">
                                                {formatToDateStr(od.due_date)}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-[11px] text-muted-foreground/70 italic block">No overdue tasks</span>
                                      )}
                                    </div>
                                  ) : statusFilter === "low_queue" || availabilityFilter === "low_queue" ? (
                                    <div className="space-y-1.5 p-2 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-xs">
                                      <div className="text-[10px] font-semibold text-emerald-400 normal-case flex items-center justify-between">
                                        <span className="flex items-center gap-1">
                                          <Gauge className="h-3 w-3 text-emerald-400" /> High Capacity (&lt;16h Backlog):
                                        </span>
                                        <span className="font-mono text-[10px] text-emerald-400 font-semibold">{memberInfo?.queuedHours || 0}h queued</span>
                                      </div>
                                      <div className="text-[11px] text-emerald-300 font-medium flex items-center justify-between gap-1 pt-0.5">
                                        <span>Ready for new task assignment</span>
                                        <button
                                          type="button"
                                          onClick={() => handleAssignTask(p.id, sectionProject(group.projectName))}
                                          className="text-[10px] font-semibold text-emerald-400 hover:underline shrink-0"
                                        >
                                          + Assign
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-2">
                                      {[
                                        { label: "Current", task: liveTask, empty: isOnLeave ? "On leave" : "No active task" },
                                        { label: "Next", task: queuedTask, empty: "—" },
                                      ].map((slot) => (
                                        <div key={slot.label} className="min-w-0">
                                          <div className="text-xs text-muted-foreground">{slot.label}</div>
                                          <div className="flex min-w-0 items-center gap-2">
                                            {slot.task ? (
                                              <>
                                                {slot.label === "Current" && (
                                                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", slot.task.started_at ? "bg-emerald-400" : "border border-muted-foreground")} title={slot.task.started_at ? "Timer on" : "Timer paused"} />
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => setActiveTaskModalItem({ task: slot.task!, member: p })}
                                                  title={slot.task.task_name}
                                                  className="min-w-0 flex-1 cursor-pointer truncate text-left text-[13px] text-foreground hover:underline"
                                                >
                                                  {slot.task.task_name}
                                                </button>
                                              </>
                                            ) : (
                                              <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{slot.empty}</span>
                                            )}
                                            {slot.label === "Current" && !slot.task && !isOnLeave && (
                                              <button
                                                type="button"
                                                onClick={() => handleAssignTask(p.id, sectionProject(group.projectName))}
                                                className="shrink-0 cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                                              >
                                                + Assign
                                              </button>
                                            )}
                                          </div>
                                          {groupBy === "member" && slot.task && (
                                            <div className="truncate text-[11px] text-muted-foreground" title={slot.task.project_name ?? undefined}>{slot.task.project_name?.trim() || "No project"}</div>
                                          )}
                                        </div>
                                      ))}
                                      {liveTask?.started_at && <TaskHoursBadges task={liveTask} variant="badges" className="max-w-full shrink-0 text-[11px]" />}
                                    </div>
                                  )}

                                  {/* Today's load, with today's completed work */}
                                  <div className="mt-auto flex items-center gap-2">
                                    <div className="min-w-0 flex-1">{loadBar(p.id)}</div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCompletedTodayModalItem({
                                          member: p,
                                          tasks: memberInfo?.completedTodayTasks || [],
                                          totalHours: memberInfo?.completedTodayHours || 0,
                                        });
                                      }}
                                      className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] tabular-nums text-muted-foreground hover:text-foreground"
                                      title="Click to view Completed Today & History breakdown"
                                    >
                                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                                      {Math.round(Number(memberInfo?.completedTodayHours || 0) * 10) / 10}h done
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="p-4 text-center text-xs text-muted-foreground/50 italic bg-muted/10 rounded-lg border border-dashed border-border/40">
                            No members currently working on this project
                          </div>
                        )}
                      </div>
                    </div>

                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="p-12 text-center bg-card border border-border rounded-lg space-y-3">
              <Briefcase className="h-8 w-8 text-muted-foreground mx-auto" />
              <div className="text-sm font-semibold text-foreground">{groupBy === "member" ? "No members found" : "No Project Workload Found"}</div>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No active projects or members match your current filters. Try turning off "Active Work Only" or clearing search.
              </p>
              <Button size="sm" variant="outline" onClick={resetFilters} className="text-xs font-semibold">
                Reset Filters
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 1. CURRENT WORK MINI MODAL */}
      <Dialog
        open={!!activeTaskModalItem}
        onOpenChange={(open) => {
          if (!open) setActiveTaskModalItem(null);
        }}
      >
        <DialogContent className="max-w-md bg-popover border border-border shadow-2xl rounded-xl p-5 text-popover-foreground space-y-4">
          {activeTaskModalItem && (
            <>
              <DialogHeader className="space-y-1.5 border-b border-border pb-3">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={activeTaskModalItem.task.status as TaskStatus} reason={activeTaskModalItem.task.hold_reason} timerRunning={!!activeTaskModalItem.task.started_at} />
                  {activeTaskModalItem.task.task_code && (
                    <span className="font-mono text-xs text-muted-foreground font-semibold">
                      {activeTaskModalItem.task.task_code}
                    </span>
                  )}
                </div>
                <DialogTitle className="text-base font-semibold text-foreground leading-snug">
                  {activeTaskModalItem.task.task_name}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Task details for {activeTaskModalItem.member.display_name}
                </DialogDescription>
              </DialogHeader>

              {/* Task Details */}
              <div className="space-y-3 text-xs">
                {/* Member Assigned */}
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted/40 border border-border">
                  <div className="flex items-center gap-2">
                    <Avatar className="h-7 w-7 border border-border bg-card">
                      {activeTaskModalItem.member.avatar_url ? (
                        <AvatarImage src={activeTaskModalItem.member.avatar_url} alt="" />
                      ) : (
                        <AvatarFallback className="text-foreground text-xs font-semibold bg-primary/20">
                          {activeTaskModalItem.member.display_name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      )}
                    </Avatar>
                    <span className="font-medium text-foreground">
                      {activeTaskModalItem.member.display_name}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-mono">
                    {activeTaskModalItem.member.email || "Team Member"}
                  </span>
                </div>

                {/* What they are doing (Remarks / Notes) */}
                <div className="space-y-1">
                  <div className="font-semibold text-foreground flex items-center gap-1 text-[11px] normal-case">
                    <Layers className="h-3 w-3 text-primary" /> Task Remarks & Notes:
                  </div>
                  <div className="p-3 rounded-lg bg-card border border-border text-foreground text-xs leading-relaxed max-h-32 overflow-y-auto">
                    {activeTaskModalItem.task.remarks && activeTaskModalItem.task.remarks.trim() ? (
                      activeTaskModalItem.task.remarks
                    ) : (
                      <span className="text-muted-foreground italic">No detailed remarks provided for this task.</span>
                    )}
                  </div>
                </div>

                {/* Metadata Pills */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded bg-muted/30 border border-border space-y-0.5">
                    <span className="text-[10px] text-muted-foreground normal-case font-semibold">Project</span>
                    <div className="font-medium text-foreground truncate">
                      {activeTaskModalItem.task.project_name || "General"}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-muted/30 border border-border space-y-1">
                    <span className="text-[10px] text-muted-foreground normal-case font-semibold block">Task Hours</span>
                    <TaskHoursBadges task={activeTaskModalItem.task} variant="badges" />
                  </div>
                </div>
              </div>

              <DialogFooter className="border-t border-border pt-3 flex items-center justify-between gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const task = activeTaskModalItem.task;
                    setActiveTaskModalItem(null);
                    handleEditTask(task);
                  }}
                  className="h-8 text-xs border-border bg-card text-foreground hover:bg-accent"
                >
                  <Pencil className="h-3 w-3 mr-1 text-primary" /> Edit Task
                </Button>
                <Button
                  size="sm"
                  onClick={() => setActiveTaskModalItem(null)}
                  className="h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 2. UPCOMING TASKS MINI MODAL */}
      <Dialog
        open={!!upcomingTasksModalItem}
        onOpenChange={(open) => {
          if (!open) setUpcomingTasksModalItem(null);
        }}
      >
        <DialogContent className="max-w-xl bg-popover border border-border shadow-2xl rounded-xl p-5 text-popover-foreground space-y-4">
          {upcomingTasksModalItem && (
            <>
              <DialogHeader className="space-y-1.5 border-b border-border pb-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Avatar className="h-7 w-7 border border-border bg-muted">
                      {upcomingTasksModalItem.member.avatar_url ? (
                        <AvatarImage src={upcomingTasksModalItem.member.avatar_url} alt="" />
                      ) : (
                        <AvatarFallback className="text-foreground text-xs font-semibold bg-primary/20">
                          {upcomingTasksModalItem.member.display_name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      )}
                    </Avatar>
                    <span className="font-semibold text-sm text-foreground">
                      {upcomingTasksModalItem.member.display_name}
                    </span>
                  </div>
                  <Badge variant="outline" className="border-amber-500/30 text-amber-400 bg-amber-500/10 font-mono text-xs">
                    {upcomingTasksModalItem.tasks.length} Upcoming Tasks Queued
                  </Badge>
                </div>

                <DialogTitle className="text-base font-semibold text-foreground">
                  Upcoming Work Queue
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Queued and pending tasks assigned to {upcomingTasksModalItem.member.display_name}
                </DialogDescription>
              </DialogHeader>

              {/* Tasks List */}
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {upcomingTasksModalItem.tasks.length > 0 ? (
                  upcomingTasksModalItem.tasks.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => {
                        setUpcomingTasksModalItem(null);
                        setInspectTaskItem({ task, profile: upcomingTasksModalItem.member });
                      }}
                      className="p-3 rounded-lg bg-card border border-border hover:border-primary/40 transition-all space-y-1.5 text-xs group cursor-pointer"
                      title="Click to view all task details"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
                            {task.task_code || "TSK"}
                          </span>
                          <span className="font-semibold text-foreground truncate group-hover:text-primary">
                            {task.task_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <PriorityBadge priority={task.priority} />
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUpcomingTasksModalItem(null);
                              handleEditTask(task);
                            }}
                            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                            title="Edit task"
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>

                      {task.remarks && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2 pl-1">
                          {task.remarks}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground border-t border-border/60 pt-1.5">
                        <div className="flex items-center gap-2">
                          {task.project_name && (
                            <span className="text-[10px] text-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                              {task.project_name}
                            </span>
                          )}
                          <span className="font-mono text-amber-400">
                            ⏱ {task.planned_hours || 1} hrs planned
                          </span>
                        </div>
                        {task.due_date && (
                          <span className="font-mono text-[10px] flex items-center gap-1">
                            <Calendar className="h-2.5 w-2.5 text-muted-foreground" />
                            Due: {formatToDateStr(task.due_date)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="py-8 text-center text-xs text-muted-foreground italic">
                    No upcoming tasks queued for this member.
                  </div>
                )}
              </div>

              <DialogFooter className="border-t border-border pt-3 flex items-center justify-between gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const memberId = upcomingTasksModalItem.member.id;
                    setUpcomingTasksModalItem(null);
                    handleAssignTask(memberId);
                  }}
                  className="h-8 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Task for {upcomingTasksModalItem.member.display_name.split(" ")[0]}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setUpcomingTasksModalItem(null)}
                  className="h-8 text-xs border-border bg-card text-foreground hover:bg-accent"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Completed Today & History Tasks Dialog */}
      <Dialog
        open={!!completedTodayModalItem}
        onOpenChange={(open) => {
          if (!open) setCompletedTodayModalItem(null);
        }}
      >
        <DialogContent className="max-w-lg bg-card border-border shadow-2xl rounded-xl p-5 text-foreground z-[999] max-h-[85vh] flex flex-col justify-between">
          {completedTodayModalItem && (() => {
            const mInfo = memberData.find((md) => md.profile.id === completedTodayModalItem.member.id);
            const totalHistCount = mInfo?.completedTasks.length || completedTodayModalItem.tasks.length;

            return (
              <>
                <DialogHeader className="space-y-2 border-b border-border pb-3 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar className="h-8 w-8 border border-border">
                        {completedTodayModalItem.member.avatar_url ? (
                          <AvatarImage
                            src={completedTodayModalItem.member.avatar_url}
                            alt={completedTodayModalItem.member.display_name}
                          />
                        ) : (
                          <AvatarFallback className="text-foreground text-xs font-semibold bg-muted">
                            {completedTodayModalItem.member.display_name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        )}
                      </Avatar>
                      <div>
                        <span className="font-semibold text-sm text-foreground">
                          {completedTodayModalItem.member.display_name}
                        </span>
                        <span className="text-[11px] text-muted-foreground block">
                          Work Activity & Completed Tasks History
                        </span>
                      </div>
                    </div>
                    <Badge variant="outline" className="border-border text-muted-foreground bg-muted/30 font-mono text-xs">
                      <CheckCircle2 className="h-3 w-3 mr-1 text-emerald-400" />
                      {completedTodayModalItem.totalHours} hrs done today
                    </Badge>
                  </div>
                </DialogHeader>

                {/* Main Content Area */}
                <div className="space-y-4 overflow-y-auto pr-1 py-3 flex-1 text-xs">
                  {/* 1. Completed Today Banner */}
                  <div className="p-3 bg-muted/30 border border-border/70 rounded-lg space-y-2">
                    <div className="flex items-center justify-between font-semibold text-foreground">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span>Completed Today</span>
                      </div>
                      <span className="font-mono text-muted-foreground text-[11px]">
                        {completedTodayModalItem.totalHours} hrs ({completedTodayModalItem.tasks.length} tasks)
                      </span>
                    </div>

                    {completedTodayModalItem.tasks.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {completedTodayModalItem.tasks.map((task) => (
                          <div
                            key={task.id}
                            onClick={() => {
                              setCompletedTodayModalItem(null);
                              setInspectTaskItem({ task, profile: completedTodayModalItem.member });
                            }}
                            className="p-2 rounded bg-card border border-border/50 hover:border-primary/40 cursor-pointer flex items-center justify-between gap-2 transition-colors"
                          >
                            <span className="truncate text-foreground font-medium" title={task.task_name}>• {task.task_name}</span>
                            <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                              {task.actual_hours || task.planned_hours || 0}h
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-muted-foreground/70 italic">No tasks completed today.</div>
                    )}
                  </div>

                  {/* 2. Completed Tasks History Section (Matching Image #1) */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-foreground border-b border-border/60 pb-1.5">
                      <span>Completed Tasks History</span>
                      <span className="font-mono text-[11px] text-muted-foreground">{totalHistCount} Total</span>
                    </div>

                    {mInfo?.historyList && mInfo.historyList.length > 0 ? (
                      <div className="space-y-3">
                        {mInfo.historyList.map((hist) => (
                          <div key={hist.dateStr} className="space-y-1 bg-muted/20 border border-border/40 p-2.5 rounded-lg">
                            <div className="flex items-center justify-between font-semibold text-foreground text-xs">
                              <span>
                                {USE_DUE_DATE_AND_PLANNED_FALLBACK ? "Due " : ""}
                                {hist.formattedDate} {hist.relativeLabel ? `(${hist.relativeLabel})` : ""}
                              </span>
                              <span className="font-mono text-[11px] text-foreground">{hist.totalHours} hrs</span>
                            </div>

                            <div className="space-y-1 pl-1 pt-1">
                              {hist.tasks.map((t) => (
                                <div
                                  key={t.id}
                                  onClick={() => {
                                    setCompletedTodayModalItem(null);
                                    setInspectTaskItem({ task: t, profile: completedTodayModalItem.member });
                                  }}
                                  className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                                >
                                  <span className="truncate" title={t.task_name}>• {t.task_name}</span>
                                  <CompletionBadges task={t} />
                                  <span className="font-mono text-[10px] text-muted-foreground shrink-0 ml-auto">
                                    {t.actual_hours || t.planned_hours || 0}h
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-4 text-center text-xs text-muted-foreground/70 italic bg-muted/10 rounded-lg">
                        No previous task history recorded.
                      </div>
                    )}
                  </div>
                </div>

                <DialogFooter className="border-t border-border pt-3 shrink-0 flex items-center justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCompletedTodayModalItem(null)}
                    className="h-8 text-xs border-border bg-card text-foreground hover:bg-accent"
                  >
                    Close
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Full Project Details & Workload Dialog */}
      <Dialog
        open={!!inspectProjectModalItem}
        onOpenChange={(open) => {
          if (!open) setInspectProjectModalItem(null);
        }}
      >
        <DialogContent className="max-w-xl bg-card border-border shadow-2xl rounded-xl p-5 text-foreground z-[999] max-h-[85vh] flex flex-col justify-between">
          {inspectProjectModalItem && (
            <>
              <DialogHeader className="space-y-2 border-b border-border pb-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center shrink-0">
                      <Briefcase className="h-5 w-5 text-blue-400" />
                    </div>
                    <div className="min-w-0">
                      <DialogTitle className="text-base font-semibold text-foreground truncate">
                        {inspectProjectModalItem.projectName}
                      </DialogTitle>
                      <DialogDescription className="text-xs text-muted-foreground truncate">
                        Client: {inspectProjectModalItem.clientName || "Internal"}
                      </DialogDescription>
                    </div>
                  </div>
                  <Badge variant="outline" className="border-blue-500/30 text-blue-400 bg-blue-500/10 font-mono text-xs shrink-0">
                    ● {inspectProjectModalItem.activeTasksCount} Active Work
                  </Badge>
                </div>
              </DialogHeader>

              {/* Project Stats & Members Breakdown */}
              <div className="space-y-4 overflow-y-auto pr-1 py-3 flex-1 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border text-center space-y-0.5">
                    <span className="text-[10px] normal-case font-semibold text-muted-foreground block">Total Tasks</span>
                    <span className="text-sm font-semibold text-foreground font-mono">{inspectProjectModalItem.totalProjectTasks}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border text-center space-y-0.5">
                    <span className="text-[10px] normal-case font-semibold text-muted-foreground block">Planned Hours</span>
                    <span className="text-sm font-semibold text-blue-400 font-mono">{inspectProjectModalItem.totalPlannedHours}h</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border text-center space-y-0.5">
                    <span className="text-[10px] normal-case font-semibold text-muted-foreground block">Team Members</span>
                    <span className="text-sm font-semibold text-foreground font-mono">{inspectProjectModalItem.members.length}</span>
                  </div>
                </div>

                {/* Team Workload List */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-foreground block">Assigned Team Members & Live Work</span>
                  <div className="space-y-2">
                    {inspectProjectModalItem.members.map((m: any) => {
                      const p = m.profile;
                      const liveT = m.activeTasks[0];
                      const upcomingT = m.upcomingTasks[0];

                      return (
                        <div key={p.id} className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Avatar className="h-6 w-6 border border-border">
                                {p.avatar_url ? (
                                  <AvatarImage src={p.avatar_url} />
                                ) : (
                                  <AvatarFallback className="bg-muted text-[9px] font-semibold">
                                    {p.display_name.slice(0, 2).toUpperCase()}
                                  </AvatarFallback>
                                )}
                              </Avatar>
                              <span className="font-semibold text-foreground text-xs">{p.display_name}</span>
                            </div>
                            {liveT ? (
                              <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30 text-[9px] font-semibold">
                                ● WORKING NOW
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[9px] text-muted-foreground border-border">
                                Idle / Queued
                              </Badge>
                            )}
                          </div>

                          {liveT ? (
                            <div className="text-[11px] text-foreground pl-8 font-medium flex items-center justify-between">
                              <span className="truncate" title={liveT.task_name}>• Current Task: {liveT.task_name}</span>
                              <span className="font-mono text-[10px] text-muted-foreground">{liveT.planned_hours || 0}h</span>
                            </div>
                          ) : upcomingT ? (
                            <div className="text-[11px] text-muted-foreground pl-8 flex items-center justify-between">
                              <span className="truncate" title={upcomingT.task_name}>• Next: {upcomingT.task_name}</span>
                              <span className="font-mono text-[10px] text-muted-foreground">{upcomingT.planned_hours || 0}h</span>
                            </div>
                          ) : (
                            <div className="text-[11px] text-emerald-400 pl-8 italic">No active task assigned</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <DialogFooter className="border-t border-border pt-3 shrink-0 flex items-center justify-between gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const pName = inspectProjectModalItem.projectName;
                    setInspectProjectModalItem(null);
                    handleAssignTask(null, pName);
                  }}
                  className="h-8 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Assign Task to {inspectProjectModalItem.projectName}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setInspectProjectModalItem(null)}
                  className="h-8 text-xs border-border bg-card text-foreground hover:bg-accent"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Task Creation & Edit Form Dialog */}
      {user && (
        <TaskFormDialog
          open={taskDialogOpen}
          onOpenChange={(open) => {
            setTaskDialogOpen(open);
            if (!open) {
              setEditingTask(null);
              setSelectedAssignMemberId(null);
              setSelectedPresetProjectName(null);
            }
          }}
          userId={user.id}
          initial={
            editingTask
              ? editingTask
              : selectedAssignMemberId || selectedPresetProjectName
              ? ({
                  assigned_to: selectedAssignMemberId,
                  project_name: selectedPresetProjectName || undefined,
                  priority: "Medium",
                  status: "To Do",
                } as Partial<Task> as any)
              : null
          }
          onSaved={() => {
            setTaskDialogOpen(false);
            setEditingTask(null);
            setSelectedAssignMemberId(null);
            setSelectedPresetProjectName(null);
            refresh.schedule(["capacity-tasks"]);
          }}
        />
      )}

      {/* Member Inspection Drawer */}
      {inspectMemberId && (
        <ExecutiveMemberInspectionDrawer
          memberId={inspectMemberId}
          onClose={() => setInspectMemberId(null)}
          profiles={profiles}
          tasks={tasks}
          projects={projects}
          checkins={[]}
        />
      )}

      {/* Universal Task Inspection Modal */}
      {inspectTaskItem && (
        <TaskDetailModal
          task={inspectTaskItem.task}
          open={!!inspectTaskItem}
          onOpenChange={(open) => {
            if (!open) setInspectTaskItem(null);
          }}
          assignedProfile={inspectTaskItem.profile || null}
          onEditTask={(task) => {
            setInspectTaskItem(null);
            handleEditTask(task);
          }}
          onTaskUpdated={() => {
            refresh.schedule(["capacity-tasks"]);
          }}
        />
      )}
    </div>
  );
}
