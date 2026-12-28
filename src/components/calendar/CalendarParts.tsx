import React from "react";
import { ChevronLeft, ChevronRight, CalendarOff } from "lucide-react";
import type { Task, Leave } from "@/lib/types";
import { StatusGlyph } from "@/components/StatusGlyph";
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
        "flex w-full min-w-0 cursor-pointer gap-1.5 rounded bg-raised px-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent",
        wrap ? "items-start py-1 leading-snug" : "h-[22px] items-center",
        isDone(event) && "text-muted-foreground",
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", KIND_META[event.kind].dot, wrap && "mt-[5px]")} />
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
const MAX_CHIPS = 3;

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
  onDayClick,
  onEventClick,
}: {
  cells: Array<{ date: Date; isCurrentMonth: boolean }>;
  eventsFor: (date: Date) => CalEvent[];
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
      <div className="grid flex-1 auto-rows-[minmax(64px,1fr)] grid-cols-7 border-b border-border sm:auto-rows-[minmax(128px,1fr)] lg:border-b-0">
        {cells.map(({ date, isCurrentMonth }, idx) => {
          const dateStr = toLocalISO(date);
          const events = eventsFor(date);
          const onLeave = events.filter((e) => e.kind === "leave").length;
          const shown = events.slice(0, MAX_CHIPS);
          const more = events.length - shown.length;
          const weekend = idx % 7 === 0 || idx % 7 === 6;
          return (
            <div
              key={dateStr}
              onClick={() => onDayClick(date)}
              className={cn(
                "min-w-0 cursor-pointer overflow-hidden border-border p-1 transition-colors hover:bg-raised/60 sm:p-1.5",
                idx % 7 > 0 && "border-l",
                idx > 6 && "border-t",
                weekend && "bg-card/60",
              )}
            >
              <div className={cn(!isCurrentMonth && "opacity-40")}>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <DayNumber date={date} isToday={dateStr === todayStr} onClick={() => onDayClick(date)} />
                  {onLeave > 0 && <span className="hidden truncate pr-1 text-[11px] text-muted-foreground lg:block">{onLeave} on leave</span>}
                </div>
                <div className="hidden flex-col gap-0.5 sm:flex">
                  {shown.map((e) => (
                    <EventChip key={e.id} event={e} onClick={() => onEventClick(e, date)} />
                  ))}
                  {more > 0 && <div className="truncate px-1.5 text-[11px] leading-4 text-muted-foreground">+{more} more</div>}
                </div>
                {/* Mobile: dots only, the day panel has the details */}
                <div className="flex flex-wrap justify-center gap-1 sm:hidden">
                  {events.slice(0, 6).map((e) => (
                    <span key={e.id} className={cn("h-1.5 w-1.5 rounded-full", KIND_META[e.kind].dot)} />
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
  onDayClick,
  onEventClick,
}: {
  days: Date[];
  eventsFor: (date: Date) => CalEvent[];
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
            "min-w-0 cursor-pointer border-border p-2 transition-colors hover:bg-raised/60",
            i > 0 && "border-t md:border-l md:border-t-0",
            (i === 0 || i === 6) && "bg-card/60",
          )}
        >
          <div className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            {WEEKDAYS[d.getDay()]}
            <DayNumber date={d} isToday={toLocalISO(d) === todayStr} onClick={() => onDayClick(d)} />
          </div>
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
  onOpen,
  onEventClick,
}: {
  date: Date;
  events: CalEvent[];
  onOpen: () => void;
  onEventClick: EventClickHandler;
}) {
  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-4 md:px-4">
      <div className="mb-2 flex items-center justify-between gap-2 px-2.5">
        <h3 className="text-[13px] font-medium text-muted-foreground">
          {events.length} {events.length === 1 ? "event" : "events"}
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
  onDayClick,
  onEventClick,
}: {
  days: Date[];
  eventsFor: (date: Date) => CalEvent[];
  onDayClick: (date: Date) => void;
  onEventClick: EventClickHandler;
}) {
  const todayStr = toLocalISO(new Date());
  const rows = days.map((d) => ({ d, events: eventsFor(d) })).filter((r) => r.events.length > 0);
  if (rows.length === 0) return <EmptyState text="No events in this month." />;
  return (
    <div className="divide-y divide-border">
      {rows.map(({ d, events }) => (
        <div key={toLocalISO(d)} className="grid grid-cols-[64px_1fr] gap-2 px-2 py-1.5 sm:grid-cols-[110px_1fr] md:px-4">
          <button
            type="button"
            onClick={() => onDayClick(d)}
            className={cn(
              "h-10 cursor-pointer text-left text-xs hover:text-foreground",
              toLocalISO(d) === todayStr ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            {d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
          </button>
          <div className="min-w-0">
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
