import React from "react";
import { ChevronLeft, ChevronRight, CalendarOff } from "lucide-react";
import type { Task, Leave } from "@/lib/types";
import { StatusGlyph } from "@/components/StatusGlyph";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { HoursBar, HoursPill } from "@/components/calendar/HoursParts";
import type { DayHours } from "@/lib/month-hours";
import { cn } from "@/lib/utils";
import { toLocalISO } from "@/lib/format";

/* ------------------------------------------------------------------ */
/* Event model + colour coding                                         */
/* ------------------------------------------------------------------ */

export type EventKind = "my" | "team" | "leave" | "tentative" | "wfh" | "office" | "public";

export interface CalEvent {
  id: string;
  kind: EventKind;
  label: string;
  /** Short tag shown at the right of the chip (e.g. WFH / Leave). */
  tag?: string;
  emoji?: string;
  task?: Task;
  leave?: Leave;
}

// Fixed colours where the theme maps the Tailwind hue to grey (blue, purple, cyan): the legend needs each kind to differ.
export const KIND_META: Record<EventKind, { dot: string; name: string }> = {
  my: { dot: "bg-[#6e8bf5]", name: "My tasks" },
  team: { dot: "bg-[#b58af0]", name: "Team tasks" },
  leave: { dot: "bg-emerald-400", name: "Leave" },
  wfh: { dot: "bg-[#4cb8c4]", name: "WFH" },
  tentative: { dot: "border border-orange-400", name: "Tentative leave" },
  office: { dot: "bg-rose-400", name: "Office closed" },
  public: { dot: "bg-amber-400", name: "Public holiday" },
};

export type EventClickHandler = (event: CalEvent, date: Date) => void;
/** The logged hours to show on a day; null when there are none to show. */
type HoursRenderer = (date: Date) => React.ReactNode;

const isDone = (e: CalEvent) => e.task?.status === "Completed";

/** Explains the dot colours, and shows or hides each kind when clicked. */
export function CalendarLegend({
  kinds,
  visible,
  onToggle,
}: {
  kinds: EventKind[];
  visible: Record<EventKind, boolean>;
  onToggle: (kind: EventKind) => void;
}) {
  return (
    <div role="group" aria-label="Legend" className="flex flex-wrap items-center gap-x-0.5 gap-y-1">
      {kinds.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={visible[k]}
          onClick={() => onToggle(k)}
          title={`${visible[k] ? "Hide" : "Show"} ${KIND_META[k].name}`}
          className={cn(
            "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs transition-colors hover:bg-raised",
            visible[k] ? "text-muted-foreground hover:text-foreground" : "text-muted-foreground/50 line-through",
          )}
        >
          <span className={cn("h-2 w-2 shrink-0 rounded-full", KIND_META[k].dot, !visible[k] && "opacity-30")} />
          {KIND_META[k].name}
        </button>
      ))}
    </div>
  );
}

/** One-line chip for the month and week grids. */
function EventChip({ event, wrap = false, onClick }: { event: CalEvent; wrap?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`${event.label} · ${event.tag ?? event.task?.status ?? KIND_META[event.kind].name}`}
      className={cn(
        "flex w-full min-w-0 cursor-pointer gap-1.5 rounded bg-raised/50 px-1.5 text-left text-xs text-foreground/90 transition-colors hover:bg-accent",
        wrap ? "items-start py-1 leading-snug" : "h-[22px] items-center",
        isDone(event) && "text-muted-foreground",
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full opacity-60", KIND_META[event.kind].dot, wrap && "mt-[5px]")} />
      <span className={cn("min-w-0 flex-1", wrap ? "line-clamp-3 break-words" : "truncate")}>{event.label}</span>
      {event.tag && <span className="shrink-0 text-[10px] text-muted-foreground">{event.tag}</span>}
    </button>
  );
}

/** Full-width row for the day and list views. */
function EventRow({ event, onClick }: { event: CalEvent; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-raised"
    >
      <span className={cn("h-2 w-2 shrink-0 rounded-full", KIND_META[event.kind].dot)} />
      {event.task?.task_code && (
        <span className="hidden w-14 shrink-0 truncate text-xs tabular-nums text-muted-foreground sm:block">{event.task.task_code}</span>
      )}
      <span className={cn("min-w-0 flex-1 break-words text-[13px] text-foreground", isDone(event) && "text-muted-foreground")}>{event.label}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        {event.task && <StatusGlyph status={event.task.status} className="h-3.5 w-3.5" />}
        {event.task?.status ?? event.tag ?? KIND_META[event.kind].name}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Month grid                                                          */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_TASKS = 2;

const AWAY: Array<[kind: EventKind, label: string]> = [
  ["leave", "on leave"],
  ["wfh", "WFH"],
  ["tentative", "tentative"],
];
const isAway = (e: CalEvent) => AWAY.some(([k]) => k === e.kind);

/** Everyone on leave or WFH that day in one chip ("3 on leave · 1 WFH"); click it for the names. */
function AwayChip({ events, date, onEventClick }: { events: CalEvent[]; date: Date; onEventClick: EventClickHandler }) {
  const [open, setOpen] = React.useState(false);
  const groups = AWAY.map(([kind, label]) => ({ kind, label, n: events.filter((e) => e.kind === kind).length })).filter((g) => g.n);
  const day = date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return (
    // Modal, so that the click that closes it does not also open the day underneath.
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label={`${groups.map((g) => `${g.n} ${g.label}`).join(", ")} on ${day}. Show names`}
          className="flex min-h-5 min-w-0 cursor-pointer flex-wrap items-center gap-x-2 rounded px-1.5 text-left text-[11px] leading-5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {groups.map((g) => (
            <span key={g.kind} className="flex items-center gap-1 whitespace-nowrap">
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full opacity-60", KIND_META[g.kind].dot)} />
              {g.n} {g.label}
            </span>
          ))}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-1.5" onClick={(e) => e.stopPropagation()}>
        <p className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">{day}</p>
        <div className="max-h-64 overflow-y-auto">
          {events.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setOpen(false);
                onEventClick(e, date);
              }}
              className="flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded px-2 text-left text-[13px] text-foreground hover:bg-accent"
            >
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", KIND_META[e.kind].dot)} />
              <span className="min-w-0 flex-1 truncate">{e.label}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">{e.leave?.leave_type === "half_day" ? "Half day" : e.tag}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DayNumber({ date, isToday, onClick }: { date: Date; isToday: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={`Open ${date.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`}
      aria-current={isToday ? "date" : undefined}
      className={cn(
        "grid h-6 min-w-6 cursor-pointer place-items-center rounded-full px-1 text-xs font-medium tabular-nums",
        isToday ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {date.getDate()}
    </button>
  );
}

export function MonthGrid({
  cells,
  eventsFor,
  hoursOf,
  onDayClick,
  onEventClick,
}: {
  cells: Array<{ date: Date; isCurrentMonth: boolean }>;
  eventsFor: (date: Date) => CalEvent[];
  /** null on days with no hours to show. */
  hoursOf: (date: Date) => DayHours | null;
  onDayClick: (date: Date) => void;
  onEventClick: EventClickHandler;
}) {
  const todayStr = toLocalISO(new Date());
  return (
    <div className="flex min-h-full flex-col">
      <div className="sticky top-0 z-10 grid grid-cols-7 border-b border-border bg-background text-xs text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-2.5 py-2">
            <span className="hidden sm:inline">{d}</span>
            <span className="sm:hidden">{d[0]}</span>
          </div>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-[minmax(min-content,1fr)] grid-cols-7 border-b border-border lg:border-b-0">
        {cells.map(({ date, isCurrentMonth }, idx) => {
          const dateStr = toLocalISO(date);
          const events = eventsFor(date);
          const hours = hoursOf(date);
          const holidays = events.filter((e) => e.kind === "office" || e.kind === "public");
          const tasks = events.filter((e) => e.task);
          const away = events.filter(isAway);
          const more = tasks.length - MAX_TASKS;
          const weekend = idx % 7 === 0 || idx % 7 === 6;
          const isToday = dateStr === todayStr;
          return (
            <div
              key={dateStr}
              onClick={() => onDayClick(date)}
              className={cn(
                "@container min-h-16 min-w-0 cursor-pointer overflow-hidden border-border/50 p-1 transition-colors hover:bg-raised/40 sm:min-h-32 sm:p-2.5",
                idx % 7 > 0 && "border-l",
                idx > 6 && "border-t",
                weekend && "bg-card/40",
                isToday && "bg-raised/50 ring-1 ring-inset ring-primary/25",
              )}
            >
              <div className={cn(!isCurrentMonth && "opacity-40")}>
                <div className="mb-1 flex flex-col items-center justify-between sm:flex-row sm:gap-1">
                  <span className="flex items-center gap-1.5">
                    <DayNumber date={date} isToday={isToday} onClick={() => onDayClick(date)} />
                    {isToday && <span className="hidden text-[11px] font-medium text-foreground @min-[8.5rem]:inline">Today</span>}
                  </span>
                  {hours && <HoursPill hours={hours} />}
                </div>
                <div className="mb-1.5 px-1 sm:mb-2.5 sm:px-0">
                  <HoursBar hours={hours} />
                </div>
                <div className="hidden flex-col gap-1 sm:flex">
                  {[...holidays, ...tasks.slice(0, MAX_TASKS)].map((e) => (
                    <EventChip key={e.id} event={e} onClick={() => onEventClick(e, date)} />
                  ))}
                  {(more > 0 || away.length > 0) && (
                    <div className="flex flex-wrap items-center justify-between gap-x-1">
                      {away.length > 0 && <AwayChip events={away} date={date} onEventClick={onEventClick} />}
                      {more > 0 && <span className="px-1.5 text-[11px] leading-5 text-muted-foreground">+{more} more</span>}
                    </div>
                  )}
                </div>
                {/* Mobile: dots only, the day panel has the details */}
                <div className="flex flex-wrap justify-center gap-1 sm:hidden">
                  {events.slice(0, 6).map((e) => (
                    <span key={e.id} className={cn("h-1.5 w-1.5 rounded-full opacity-60", KIND_META[e.kind].dot)} />
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Week / Day / List views                                             */
/* ------------------------------------------------------------------ */

export function WeekView({
  days,
  eventsFor,
  renderHours,
  onDayClick,
  onEventClick,
}: {
  days: Date[];
  eventsFor: (date: Date) => CalEvent[];
  renderHours: HoursRenderer;
  onDayClick: (date: Date) => void;
  onEventClick: EventClickHandler;
}) {
  const todayStr = toLocalISO(new Date());
  return (
    <div className="grid min-h-full grid-cols-1 md:grid-cols-7">
      {days.map((d, i) => (
        <div
          key={toLocalISO(d)}
          onClick={() => onDayClick(d)}
          className={cn(
            "@container min-w-0 cursor-pointer border-border p-2 transition-colors hover:bg-raised/60",
            i > 0 && "border-t md:border-l md:border-t-0",
            (i === 0 || i === 6) && "bg-card/60",
            toLocalISO(d) === todayStr && "bg-raised/70",
          )}
        >
          <div className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            {WEEKDAYS[d.getDay()]}
            <DayNumber date={d} isToday={toLocalISO(d) === todayStr} onClick={() => onDayClick(d)} />
          </div>
          <div className="-mt-1 mb-2 flex min-h-4">{renderHours(d)}</div>
          <div className="flex flex-col gap-1">
            {eventsFor(d).map((e) => (
              <EventChip key={e.id} event={e} wrap onClick={() => onEventClick(e, d)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DayView({
  date,
  events,
  hours,
  onOpen,
  onEventClick,
}: {
  date: Date;
  events: CalEvent[];
  hours: React.ReactNode;
  onOpen: () => void;
  onEventClick: EventClickHandler;
}) {
  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-4 md:px-4">
      <div className="mb-2 flex items-center justify-between gap-2 px-2.5">
        <h3 className="flex min-w-0 items-baseline gap-3 text-[13px] font-medium text-muted-foreground">
          {events.length} {events.length === 1 ? "event" : "events"}
          {hours}
        </h3>
        <button type="button" onClick={onOpen} className="shrink-0 cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          Open day panel
        </button>
      </div>
      {events.length === 0 ? (
        <EmptyState text="Nothing scheduled for this day." />
      ) : (
        events.map((e) => <EventRow key={e.id} event={e} onClick={() => onEventClick(e, date)} />)
      )}
    </div>
  );
}

export function ListView({
  days,
  eventsFor,
  renderHours,
  onDayClick,
  onEventClick,
}: {
  days: Date[];
  eventsFor: (date: Date) => CalEvent[];
  renderHours: HoursRenderer;
  onDayClick: (date: Date) => void;
  onEventClick: EventClickHandler;
}) {
  const todayStr = toLocalISO(new Date());
  const rows = days
    .map((d) => ({ d, events: eventsFor(d), hours: renderHours(d) }))
    .filter((r) => r.events.length > 0 || r.hours);
  if (rows.length === 0) return <EmptyState text="No events in this month." />;
  return (
    <div className="divide-y divide-border">
      {rows.map(({ d, events, hours }) => (
        <div key={toLocalISO(d)} className="grid grid-cols-[64px_1fr] gap-2 px-2 py-1.5 sm:grid-cols-[130px_1fr] md:px-4">
          <button
            type="button"
            onClick={() => onDayClick(d)}
            className={cn(
              "flex min-h-10 cursor-pointer flex-col items-start justify-start gap-0.5 pt-2.5 text-left text-xs hover:text-foreground",
              toLocalISO(d) === todayStr ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            {d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            {hours}
          </button>
          <div className="min-w-0">
            {events.length === 0 && <p className="flex min-h-10 items-center px-2.5 text-[13px] text-muted-foreground">Nothing scheduled</p>}
            {events.map((e) => (
              <EventRow key={e.id} event={e} onClick={() => onEventClick(e, d)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-16 text-xs text-muted-foreground">
      <CalendarOff className="h-5 w-5" />
      {text}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Right panel: mini calendar, today                                   */
/* ------------------------------------------------------------------ */

export function MiniCalendar({
  cells,
  title,
  eventsFor,
  onPrev,
  onNext,
  onPick,
}: {
  cells: Array<{ date: Date; isCurrentMonth: boolean }>;
  title: string;
  eventsFor: (date: Date) => CalEvent[];
  onPrev: () => void;
  onNext: () => void;
  onPick: (d: Date) => void;
}) {
  const todayStr = toLocalISO(new Date());
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <span className="flex items-center gap-1">
          <button onClick={onPrev} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={onNext} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
            <ChevronRight className="h-4 w-4" />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[10px] font-semibold text-muted-foreground">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
        {cells.map(({ date, isCurrentMonth }, i) => {
          const isToday = toLocalISO(date) === todayStr;
          const has = eventsFor(date).length > 0;
          return (
            <button
              key={i}
              onClick={() => onPick(date)}
              className={cn(
                "relative mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[11px] transition-colors",
                isToday ? "bg-primary font-semibold text-primary-foreground" : "text-foreground hover:bg-accent",
                !isCurrentMonth && !isToday && "text-muted-foreground/50",
                isCurrentMonth && i % 7 === 0 && !isToday && "text-rose-400"
              )}
            >
              {date.getDate()}
              {has && !isToday && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-primary/70" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TodayPanel({
  date,
  events,
  onOpen,
  onEventClick,
}: {
  date: Date;
  events: CalEvent[];
  onOpen: () => void;
  onEventClick: EventClickHandler;
}) {
  const wfh = events.filter((e) => e.kind === "wfh").length;
  const tasks = events.filter((e) => e.task).length;
  const summary = [wfh ? `${wfh} WFH` : "", tasks ? `${tasks} task${tasks > 1 ? "s" : ""}` : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button onClick={onOpen} className="text-sm font-semibold text-foreground hover:text-primary">
          Today · {date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}
        </button>
        {summary && <span className="text-[11px] font-medium text-primary">{summary}</span>}
      </div>
      {events.length === 0 ? (
        <div className="py-3 text-xs text-muted-foreground">Nothing scheduled today.</div>
      ) : (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {events.map((e) => (
            <li
              key={e.id}
              onClick={() => onEventClick(e, date)}
              className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 transition-colors hover:bg-accent/60"
            >
              <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", KIND_META[e.kind].dot)} />
              <div className="min-w-0">
                <div className="break-words text-xs font-medium text-foreground">{e.label}</div>
                <div className="text-[10px] text-muted-foreground">{KIND_META[e.kind].name}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
