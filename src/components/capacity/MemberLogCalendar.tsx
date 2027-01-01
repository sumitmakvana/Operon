import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { formatHoursMins } from "@/lib/format";
import { fetchTasksLoggedBetween, mergeById, windowCutoff } from "@/lib/task-window";
import type { Profile, Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  addDays,
  isWorkingDay,
  leaveToday,
  loggedByDay,
  type LoadContext,
  type LogEntry,
} from "@/lib/workload-rules";
import { leavesService } from "@/services/leaves";

type Range = "week" | "month";

const sum = (entries: LogEntry[] = []) => entries.reduce((s, e) => s + e.hours, 0);
const fmt = (day: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** First and last day of the week (Monday first) or month that holds `day`. */
function rangeOf(day: string, range: Range): [string, string] {
  const d = new Date(`${day}T00:00:00Z`);
  if (range === "week") {
    const monday = addDays(day, -((d.getUTCDay() + 6) % 7));
    return [monday, addDays(monday, 6)];
  }
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return [`${day.slice(0, 7)}-01`, last.toISOString().slice(0, 10)];
}

/** One task and the hours logged on it that day. */
export function EntryLine({ entry: e, onOpen }: { entry: LogEntry; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title={e.typed && e.timer ? `Timer: ${formatHoursMins(e.timer)}` : undefined}
      className="group flex h-7 w-full min-w-0 cursor-pointer items-center gap-2 text-left"
    >
      <span className="min-w-0 truncate text-[13px] text-foreground group-hover:underline">
        {e.task.task_name || e.task.task_code}
      </span>
      <span className="max-w-[32%] shrink-0 truncate text-[11px] text-muted-foreground">
        {e.task.project_name?.trim() || "No project"}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground">
        {e.running ? (
          <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Timer on
          </span>
        ) : (
          <span>{e.typed ? "Typed in" : e.hours ? "Timer" : "Done, no time logged"}</span>
        )}
        <span className="min-w-12 text-right font-medium tabular-nums text-foreground">
          {formatHoursMins(e.hours)}
        </span>
      </span>
    </button>
  );
}

interface Props {
  members: Profile[];
  /** Open and recently completed tasks, with worklogs (kept live by the page). */
  tasks: Task[];
  ctx: LoadContext;
  /** Leave tasks out, e.g. of other projects. */
  include: (task: Task) => boolean;
  onOpenMember: (id: string) => void;
  onOpenTask: (task: Task, member: Profile) => void;
}

/** Team Capacity, "Logged hours": a calendar of the hours each person logged, day by day. */
export function MemberLogCalendar({
  members,
  tasks,
  ctx,
  include,
  onOpenMember,
  onOpenTask,
}: Props) {
  const { today, rules } = ctx;
  const [range, setRange] = useState<Range>("week");
  const [anchor, setAnchor] = useState<string | null>(null); // null = follow today
  const [selected, setSelected] = useState<{ user: string; day: string } | null>(null);
  const [from, to] = rangeOf(anchor ?? today, range);
  const days = useMemo(() => {
    const list: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) list.push(d);
    return list;
  }, [from, to]);

  // The page already holds what was open or completed lately; only older dates need a request.
  const needsOlder = from <= windowCutoff();
  const older = useQuery({
    queryKey: ["capacity-logged", from, to],
    queryFn: () => fetchTasksLoggedBetween(from, to, today),
    enabled: needsOlder,
    staleTime: 5 * 60_000,
  });
  const { data: leaves = [] } = useQuery({
    queryKey: ["capacity-active-leaves", from, to],
    queryFn: () => leavesService.getLeaves({ startDate: from, endDate: to, status: "__all" }),
    staleTime: 5 * 60_000,
  });

  const byUser = useMemo(
    () =>
      loggedByDay(
        (needsOlder ? mergeById<Task>((older.data ?? []) as Task[], tasks) : tasks).filter(include),
        ctx,
      ),
    [needsOlder, older.data, tasks, include, ctx],
  );
  const entriesOf = (user: string, day: string) => byUser.get(user)?.get(day);
  const totalOf = (user: string) => days.reduce((s, d) => s + sum(entriesOf(user, d)), 0);
  const dayTotal = (day: string) => members.reduce((s, m) => s + sum(entriesOf(m.id, day)), 0);

  // A month is wider than most screens: start at today.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>("[data-today]");
    if (box) box.scrollLeft = cell ? cell.offsetLeft - box.clientWidth + cell.offsetWidth + 80 : 0;
  }, [from, range]);

  const move = (step: number) => {
    setSelected(null);
    setAnchor(step < 0 ? addDays(from, -1) : addDays(to, 1));
  };
  const show = (r: Range) => {
    setSelected(null);
    // From an older month, open its first week; from the current one, this week.
    setAnchor(from <= today && today <= to ? null : from);
    setRange(r);
  };
  const month = range === "month";
  const title = month
    ? fmt(from, { month: "long", year: "numeric" })
    : `${fmt(from, { day: "numeric", month: "short" })} – ${fmt(to, { day: "numeric", month: "short", year: "numeric" })}`;
  const short = (n: number) => (month ? String(Math.round(n * 10) / 10) : formatHoursMins(n));
  const sticky = "sticky left-0 z-10 bg-card";

  return (
    <section
      aria-label="Logged hours"
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap items-center gap-2 bg-raised px-3 py-2 md:px-4">
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            onClick={() => move(-1)}
            aria-label={`Previous ${range}`}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            onClick={() => move(1)}
            disabled={to >= today}
            aria-label={`Next ${range}`}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <h2 className="text-[13px] font-medium text-foreground" aria-live="polite">
          {title}
        </h2>
        {!(from <= today && today <= to) && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => {
              setSelected(null);
              setAnchor(null);
            }}
          >
            Back to today
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {needsOlder && older.isLoading
            ? "Loading…"
            : needsOlder && older.isError
              ? "Could not load the older days. Please try again."
              : "Click a day to see the tasks"}
        </span>
        <div
          role="group"
          aria-label="Period"
          className="ml-auto flex h-8 shrink-0 items-center gap-1 rounded-md border border-border bg-muted/40 p-1"
        >
          {(["week", "month"] as const).map((r) => (
            <Button
              key={r}
              size="sm"
              variant={range === r ? "secondary" : "ghost"}
              aria-pressed={range === r}
              onClick={() => show(r)}
              className={cn(
                "h-6 rounded-xs px-2.5 text-xs font-medium capitalize",
                range === r
                  ? "border border-border/80 bg-accent font-semibold text-foreground shadow-none"
                  : "text-muted-foreground hover:bg-transparent hover:text-foreground",
              )}
            >
              {r}
            </Button>
          ))}
        </div>
      </div>

      <div ref={scroller} className="relative overflow-x-auto">
        <table className={cn("w-full border-collapse text-[13px]", !month && "table-fixed")}>
          <thead>
            <tr className="border-t border-border text-[11px] text-muted-foreground">
              <th
                scope="col"
                className={cn(
                  sticky,
                  "w-36 min-w-36 px-3 py-2 text-left font-normal md:w-44 md:px-4",
                )}
              >
                Member
              </th>
              {days.map((d) => (
                <th
                  key={d}
                  scope="col"
                  data-today={d === today ? "" : undefined}
                  className={cn(
                    "px-0.5 py-2 text-center font-normal",
                    month ? "min-w-9" : "w-20",
                    d === today && "bg-accent text-foreground",
                    !isWorkingDay(d, ctx) && d !== today && "opacity-60",
                  )}
                >
                  <div>
                    {d === today && !month
                      ? "Today"
                      : fmt(d, { weekday: month ? "narrow" : "short" })}
                  </div>
                  <div className="text-[13px] font-medium tabular-nums text-foreground">
                    {Number(d.slice(8))}
                  </div>
                </th>
              ))}
              <th scope="col" className="w-20 px-3 py-2 text-right font-normal">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map((p) => {
              const open = selected?.user === p.id ? selected.day : null;
              const openEntries = open ? entriesOf(p.id, open) : undefined;
              return (
                <Fragment key={p.id}>
                  <tr className="border-t border-border">
                    <th
                      scope="row"
                      className={cn(sticky, "px-3 py-1.5 text-left font-normal md:px-4")}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenMember(p.id)}
                        title={`Open ${p.display_name}`}
                        className="flex w-full min-w-0 cursor-pointer items-center gap-2 text-left"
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
                        <span className="truncate font-medium text-foreground">
                          {p.display_name}
                        </span>
                      </button>
                    </th>
                    {days.map((d) => {
                      const entries = entriesOf(p.id, d);
                      const hours = sum(entries);
                      const { isOnLeave, isHalfDay } = leaveToday(
                        p.id,
                        leaves.filter(
                          (l) => l.start_date.slice(0, 10) <= d && l.end_date.slice(0, 10) >= d,
                        ),
                      );
                      const working = isWorkingDay(d, ctx) && !isOnLeave;
                      const pct = (hours / (rules.dailyHours * (isHalfDay ? 0.5 : 1))) * 100;
                      const label = `${p.display_name}, ${fmt(d, { weekday: "long", day: "numeric", month: "long" })}`;
                      return (
                        <td
                          key={d}
                          className={cn("p-0.5 text-center", d === today && "bg-accent/50")}
                        >
                          {entries ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSelected(open === d ? null : { user: p.id, day: d })
                              }
                              aria-expanded={open === d}
                              aria-label={`${label}: ${formatHoursMins(hours)} logged`}
                              title={`${label}\n${formatHoursMins(hours)} logged`}
                              className={cn(
                                "h-8 w-full cursor-pointer whitespace-nowrap rounded-md border border-transparent font-medium tabular-nums hover:border-border",
                                month ? "text-[11px]" : "text-xs",
                                Math.round(pct) > rules.overloadedAbovePct
                                  ? "bg-amber-400/15 text-amber-400"
                                  : pct >= rules.fullFromPct
                                    ? "bg-emerald-400/15 text-emerald-400"
                                    : "bg-muted text-foreground",
                                open === d && "border-foreground hover:border-foreground",
                              )}
                            >
                              {short(hours)}
                            </button>
                          ) : (
                            <span
                              className="grid h-8 place-items-center text-[11px] text-muted-foreground"
                              title={label}
                            >
                              {isOnLeave && isWorkingDay(d, ctx)
                                ? month
                                  ? "L"
                                  : "Leave"
                                : working && d <= today
                                  ? "–"
                                  : ""}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap px-3 text-right text-xs font-medium tabular-nums text-foreground">
                      {formatHoursMins(totalOf(p.id))}
                    </td>
                  </tr>
                  {open && openEntries && (
                    <tr>
                      <td colSpan={days.length + 2} className="bg-raised p-0">
                        <div className="sticky left-0 max-w-[calc(100vw-2rem)] px-3 py-2 md:max-w-3xl md:px-4">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>
                              {p.display_name},{" "}
                              {fmt(open, { weekday: "long", day: "numeric", month: "long" })}
                            </span>
                            <span className="font-medium tabular-nums text-foreground">
                              {formatHoursMins(sum(openEntries))}
                            </span>
                          </div>
                          {openEntries.map((e) => (
                            <EntryLine
                              key={e.task.id}
                              entry={e}
                              onOpen={() => onOpenTask(e.task, p)}
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          {members.length > 0 && (
            <tfoot>
              <tr className="border-t border-border text-xs text-muted-foreground">
                <th scope="row" className={cn(sticky, "px-3 py-2.5 text-left font-normal md:px-4")}>
                  Team total
                </th>
                {days.map((d) => {
                  const n = dayTotal(d);
                  return (
                    <td
                      key={d}
                      className={cn(
                        "whitespace-nowrap text-center tabular-nums",
                        month && "text-[11px]",
                        d === today && "bg-accent/50",
                      )}
                    >
                      {n ? short(n) : ""}
                    </td>
                  );
                })}
                <td className="whitespace-nowrap px-3 text-right font-medium tabular-nums text-foreground">
                  {formatHoursMins(days.reduce((s, d) => s + dayTotal(d), 0))}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-3 py-2 text-[11px] text-muted-foreground md:px-4">
        <span>
          <span className="text-emerald-400">Green</span>: full day
        </span>
        <span>
          <span className="text-amber-400">Yellow</span>: more than{" "}
          {formatHoursMins(rules.dailyHours)}
        </span>
        <span>– nothing logged</span>
      </p>
      {members.length === 0 && (
        <p className="border-t border-border p-8 text-center text-xs text-muted-foreground">
          No members match these filters.
        </p>
      )}
    </section>
  );
}
