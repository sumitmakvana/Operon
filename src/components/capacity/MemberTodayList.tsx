import { useState } from "react";
import { AlertOctagon, Check, ChevronDown, Plus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { Profile, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  LOAD_STATUS_LABEL,
  type LoadStatus,
  type MemberDay,
  type TaskDay,
} from "@/lib/workload-rules";

export interface MemberTodayRow {
  profile: Profile;
  day: MemberDay;
  isWfh: boolean;
  isHalfDay: boolean;
  /** Set when a status filter is on: list these tasks instead of today's. */
  listed?: Task[];
}

const STATUS_DOT: Record<LoadStatus, string> = {
  free: "border border-muted-foreground",
  available: "bg-emerald-400",
  full: "bg-amber-400",
  overloaded: "bg-rose-400",
  leave: "bg-status-hold",
  off: "bg-muted-foreground",
};
const STATUS_BAR: Record<LoadStatus, string> = {
  ...STATUS_DOT,
  free: "bg-border",
  available: "bg-emerald-400",
};

/** One line per person; the same columns for the header and the rows. */
const COLUMNS = "lg:grid-cols-[minmax(150px,1fr)_88px_minmax(0,2.8fr)_124px_164px]";
const away = (s: LoadStatus) => s === "leave" || s === "off";
const h = (n: number) => `${Math.round(n * 10) / 10}h`;

/** People who need a decision first, people who are away last. */
function rank({ day }: MemberTodayRow): number {
  if (away(day.status)) return 5;
  if (day.waiting.some((d) => d.task.status === "Blocked")) return 0;
  if (day.status === "overloaded") return 1;
  if (day.tasks.length === 0) return 2;
  return 3;
}

export function LoadPill({ status }: { status: LoadStatus }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[status])} />
      {LOAD_STATUS_LABEL[status]}
    </span>
  );
}

/** "6.5h / 8h" with a bar; the title explains the sum. */
export function LoadBar({ day, showPct = false }: { day: MemberDay; showPct?: boolean }) {
  const title = day.capacity
    ? `Today: ${h(day.logged)} logged + ${h(day.left)} left = ${h(day.hours)} of ${h(day.capacity)} (${day.pct}%)`
    : `${LOAD_STATUS_LABEL[day.status]}: no working hours today`;
  return (
    <div className="flex items-center gap-2" title={title}>
      <div className="h-1 min-w-8 flex-1 overflow-hidden rounded-full bg-border">
        <div
          className={cn("h-full rounded-full", STATUS_BAR[day.status])}
          style={{ width: `${Math.min(100, day.pct)}%` }}
        />
      </div>
      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
        {day.capacity
          ? `${h(day.hours)} / ${h(day.capacity)}${showPct ? ` · ${day.pct}%` : ""}`
          : LOAD_STATUS_LABEL[day.status]}
      </span>
    </div>
  );
}

function TaskLine({
  task,
  right,
  rightTitle,
  done,
  state,
  onOpen,
}: {
  task: Task;
  right?: string;
  rightTitle?: string;
  done?: boolean;
  state?: "Now" | "Paused";
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-6 w-full min-w-0 cursor-pointer items-center gap-2 text-left"
    >
      {done && <Check className="h-3 w-3 shrink-0 text-emerald-400" aria-label="Completed today" />}
      {state && (
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 text-[11px]",
            state === "Now" ? "font-medium text-emerald-400" : "text-muted-foreground",
          )}
          title={state === "Now" ? "The timer is on" : "In progress, the timer is paused"}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              state === "Now" ? "bg-emerald-400" : "border border-muted-foreground",
            )}
          />
          {state}
        </span>
      )}
      <span
        className={cn(
          "min-w-0 truncate text-[13px] group-hover:underline",
          done ? "text-muted-foreground" : "text-foreground",
        )}
        title={task.task_name}
      >
        {task.task_name || task.task_code}
      </span>
      <span
        className="max-w-[32%] shrink-0 truncate text-[11px] text-muted-foreground"
        title={task.project_name ?? undefined}
      >
        {task.project_name?.trim() || "No project"}
      </span>
      {right && (
        <span
          className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground"
          title={rightTitle}
        >
          {right}
        </span>
      )}
    </button>
  );
}

const hoursToday = (d: TaskDay) => ({
  right: `${d.estimated ? "~" : ""}${h(d.logged + d.left)}`,
  rightTitle: `${h(d.logged)} logged today, ${h(d.left)} left for today${d.estimated ? " (no planned hours: estimate)" : ""}`,
});

interface Props {
  rows: MemberTodayRow[];
  /** Only list tasks of this project (the load still covers the whole day). */
  projectFilter?: string;
  onOpenMember: (id: string) => void;
  onOpenTask: (task: Task, member: Profile) => void;
  onAssign: (id: string) => void;
}

/** Team Capacity, "Members": what each person is doing today, on which project, and how full the day is. */
export function MemberTodayList({
  rows,
  projectFilter,
  onOpenMember,
  onOpenTask,
  onAssign,
}: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const inProject = (t: Task) =>
    !projectFilter || (t.project_name ?? "").toLowerCase().includes(projectFilter.toLowerCase());
  const sorted = [...rows].sort(
    (a, b) => rank(a) - rank(b) || a.profile.display_name.localeCompare(b.profile.display_name),
  );

  const count = (f: (r: MemberTodayRow) => boolean) => rows.filter(f).length;
  const summary: Array<[number, string, boolean?]> = [
    [
      count((r) => !away(r.day.status) && r.day.tasks.some((d) => d.task.started_at)),
      "working now",
    ],
    [count((r) => !away(r.day.status) && r.day.tasks.length === 0), "with no task left today"],
    [count((r) => r.day.status === "overloaded"), "overloaded", true],
    [count((r) => r.day.waiting.some((d) => d.task.status === "Blocked")), "blocked", true],
    [count((r) => r.day.status === "leave"), "on leave"],
  ];

  const allOpen = rows.length > 0 && rows.every((r) => open[r.profile.id]);

  return (
    <section
      aria-label="Team today"
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-raised px-3 py-2 text-xs text-muted-foreground md:px-4">
        <h2 className="text-[13px] font-medium text-foreground">Today</h2>
        {summary.map(([n, label, alert]) => (
          <span key={label} className="whitespace-nowrap">
            <span
              className={cn(
                "font-medium tabular-nums",
                alert && n > 0 ? "text-rose-400" : "text-foreground",
              )}
            >
              {n}
            </span>{" "}
            {label}
          </span>
        ))}
        <button
          type="button"
          onClick={() =>
            setOpen(allOpen ? {} : Object.fromEntries(rows.map((r) => [r.profile.id, true])))
          }
          className="ml-auto cursor-pointer whitespace-nowrap hover:text-foreground"
        >
          {allOpen ? "Hide task lists" : "Show all tasks"}
        </button>
      </div>

      <div
        className={cn(
          "hidden gap-4 border-t border-border px-4 py-1.5 text-[11px] text-muted-foreground lg:grid",
          COLUMNS,
        )}
      >
        <span>Member</span>
        <span>Status</span>
        <span>{rows[0]?.listed ? "Matching tasks" : "Work today"}</span>
        <span>Today's load</span>
        <span>Attention</span>
      </div>

      <ul>
        {sorted.map((row) => {
          const { profile: p, day } = row;
          const isAway = away(day.status);
          const nowTask = isAway
            ? undefined
            : day.tasks.find((d) => d.task.status === "In Progress" && inProject(d.task));
          const today = [
            ...(nowTask ? [nowTask] : []),
            ...[...day.tasks.filter((d) => d !== nowTask), ...day.done].filter((d) =>
              inProject(d.task),
            ),
          ];
          const lines = row.listed
            ? row.listed.filter(inProject).map((task) => ({
                task,
                right: task.planned_hours ? h(Number(task.planned_hours)) : undefined,
                rightTitle: "Planned hours",
                done: task.status === "Completed",
              }))
            : today.map((d) => ({
                task: d.task,
                done: d.kind === "done",
                state:
                  d.kind !== "done" && !isAway && d.task.status === "In Progress"
                    ? d.task.started_at
                      ? ("Now" as const)
                      : ("Paused" as const)
                    : undefined,
                ...hoursToday(d),
              }));
          // Everything finished: one short line instead of a list of old work.
          const allDone = !row.listed && lines.length > 0 && lines.every((l) => l.done);
          const canAssign = !isAway && (day.status === "free" || day.status === "available");
          const isOpen = !!open[p.id];
          const shown = isOpen ? lines : allDone ? [] : lines.slice(0, 1);
          const hidden = lines.length - (allDone ? 0 : 1);
          const toggle = () => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }));
          const waiting = (status: Task["status"]) =>
            day.waiting.filter((d) => d.task.status === status);
          const flags: Array<[label: string, items: TaskDay[], alert: boolean, note?: string]> = [
            ["blocked", waiting("Blocked"), true],
            ["late", day.late, true, "Past the due date and not started. Not in today's load."],
            ["on hold", waiting("On Hold"), false],
            ["in review", waiting("In Review"), false],
          ];
          const active = flags.filter(([, items]) => items.length > 0);

          return (
            <li
              key={p.id}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1.5 border-t border-border px-3 py-2.5 lg:px-4 lg:py-2",
                COLUMNS,
                isAway && "opacity-70",
              )}
            >
              <div className="flex h-6 min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenMember(p.id)}
                  className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
                  title={`Open ${p.display_name}`}
                >
                  <Avatar className="h-6 w-6 shrink-0">
                    {p.avatar_url ? (
                      <AvatarImage src={p.avatar_url} alt="" />
                    ) : (
                      <AvatarFallback className="bg-accent text-[10px] font-semibold text-muted-foreground">
                        {p.display_name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    )}
                  </Avatar>
                  <span className="truncate text-[13px] font-medium text-foreground">
                    {p.display_name}
                  </span>
                </button>
                {(row.isHalfDay || (row.isWfh && day.status !== "leave")) && (
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {[row.isHalfDay && "Half day", row.isWfh && day.status !== "leave" && "WFH"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </div>

              <div className="flex h-6 items-center">
                <LoadPill status={day.status} />
              </div>

              <div className="col-span-2 flex min-w-0 items-start gap-3 lg:col-span-1">
                <div className="min-w-0 flex-1">
                  {allDone && !isOpen && (
                    <span className="flex h-6 items-center gap-2 text-[13px] text-muted-foreground">
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden />
                      All done, {lines.length} completed today
                    </span>
                  )}
                  {lines.length === 0 && (
                    <span className="flex h-6 items-center text-[13px] text-muted-foreground">
                      {isAway ? "Not working today" : "No task today"}
                    </span>
                  )}
                  {shown.map((l) => (
                    <TaskLine key={l.task.id} {...l} onOpen={() => onOpenTask(l.task, p)} />
                  ))}
                </div>
                {/* Fixed width, so the hours line up from row to row. */}
                <div className="flex h-6 w-14 shrink-0 items-center">
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={toggle}
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? "Hide" : "Show"} the task list of ${p.display_name}`}
                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      {isOpen ? "Less" : allDone ? "Show" : `+${hidden} more`}
                      <ChevronDown
                        className={cn("h-3 w-3 transition-transform", isOpen && "rotate-180")}
                      />
                    </button>
                  )}
                </div>
              </div>

              <div className="col-span-2 flex h-6 min-w-0 items-center lg:col-span-1 [&>div]:flex-1">
                <LoadBar day={day} />
              </div>

              {(active.length > 0 || canAssign) && (
                <div className="col-span-2 flex min-h-6 min-w-0 items-center gap-2.5 text-[11px] text-muted-foreground lg:col-span-1">
                  {active.slice(0, 2).map(([label, items, alert, note]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        items.length === 1 ? onOpenTask(items[0].task, p) : onOpenMember(p.id)
                      }
                      title={[note, ...items.map((d) => `• ${d.task.task_name}`)]
                        .filter(Boolean)
                        .join("\n")}
                      className={cn(
                        "inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap hover:underline",
                        alert && "font-medium text-rose-400",
                      )}
                    >
                      {label === "blocked" && <AlertOctagon className="h-3 w-3" />}
                      {items.length} {label}
                    </button>
                  ))}
                  {active.length > 2 && (
                    <button
                      type="button"
                      onClick={() => onOpenMember(p.id)}
                      title={active
                        .slice(2)
                        .map(([label, items]) => `${items.length} ${label}`)
                        .join("\n")}
                      className="shrink-0 cursor-pointer hover:text-foreground"
                    >
                      +{active.length - 2}
                    </button>
                  )}
                  {canAssign && (
                    <button
                      type="button"
                      onClick={() => onAssign(p.id)}
                      aria-label={`Assign work to ${p.display_name}`}
                      title="Assign work"
                      className="ml-auto inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border hover:bg-accent hover:text-foreground"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && (
        <p className="border-t border-border p-8 text-center text-xs text-muted-foreground">
          No members match these filters.
        </p>
      )}
    </section>
  );
}
