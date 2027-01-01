import { Button } from "@/components/ui/button";
import { formatHoursMins } from "@/lib/format";
import { shortHours, type DayHours, type MonthHours } from "@/lib/month-hours";
import { cn } from "@/lib/utils";

/** Is there anything worth showing on this day? Not on days to come, or empty days off. */
export const hasHours = (d: DayHours | null, today: string): d is DayHours =>
  !!d && (d.logged > 0 || (d.target > 0 && d.day <= today));

const hoursTitle = (d: DayHours) => {
  const over = d.logged - d.target;
  return [
    `${formatHoursMins(d.logged)} logged${d.target ? ` of ${formatHoursMins(d.target)}` : " on a day off"}${d.isHalfDay ? " (half day)" : ""}`,
    d.left > 0 && `${formatHoursMins(-over)} left`,
    d.extra > 0 && `${formatHoursMins(over)} extra`,
  ]
    .filter(Boolean)
    .join(" · ");
};

/** Month cells: the hours as plain text; only extra hours get a badge. What is left is in the tooltip and the bar. */
export function HoursPill({ hours: d }: { hours: DayHours }) {
  const dayOff = d.target === 0;
  const extra = d.extra > 0;
  return (
    <span title={hoursTitle(d)} className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] leading-4 tabular-nums text-muted-foreground">
      {/* Too narrow for the badge: the hours themselves turn amber. */}
      {!dayOff && <span className={cn(extra && "text-amber-400/90 @min-[7rem]:text-muted-foreground")}>{shortHours(d.logged)}</span>}
      {extra && (
        <span className={cn("rounded px-1 text-amber-400/90 sm:bg-amber-400/10", !dayOff && "hidden @min-[7rem]:inline")}>+{shortHours(d.extra)}</span>
      )}
    </span>
  );
}

/** Green = logged, grey = still to do, amber = extra. An empty bar keeps the cells aligned. */
export function HoursBar({ hours: d }: { hours: DayHours | null }) {
  const total = d ? Math.max(d.target, d.logged) : 0;
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`;
  return (
    <div aria-hidden title={d ? hoursTitle(d) : undefined} className={cn("flex h-0.5 overflow-hidden rounded-full", d && "bg-accent/60")}>
      {d && (
        <>
          <span className="bg-emerald-500/40" style={{ width: pct(Math.min(d.logged, d.target)) }} />
          {d.extra > 0 && <span className="bg-amber-500/40" style={{ width: pct(d.logged - d.target) }} />}
        </>
      )}
    </div>
  );
}

/** Week, Day and List views, which have room for words: "4h · 4h left", "Today · 8.6h · +0.6h extra". */
export function HoursLabel({ hours: d, today }: { hours: DayHours; today: string }) {
  return (
    <span title={hoursTitle(d)} className="min-w-0 text-[11px] leading-4 tabular-nums text-muted-foreground">
      {d.day === today && <span className="font-medium text-foreground">Today · </span>}
      <span className={cn("font-semibold", d.logged > 0 && "text-foreground")}>{shortHours(d.logged)}</span>
      {d.left > 0 && <span className="whitespace-nowrap"> · {shortHours(d.left)} left</span>}
      {d.extra > 0 && <span className="whitespace-nowrap text-amber-400"> · +{shortHours(d.extra)} extra</span>}
    </span>
  );
}

const STATUS_TONE: Record<MonthHours["status"]["tone"], [text: string, dot: string]> = {
  good: ["text-emerald-400", "bg-emerald-400"],
  warn: ["text-amber-400", "bg-amber-400"],
  muted: ["text-muted-foreground", "bg-muted-foreground"],
};

/** Bottom bar: one person's month. */
export function MonthHoursBar({
  who,
  month,
  totals: t,
  isError,
  onRetry,
}: {
  /** "Your hours" or the member's name. */
  who: string;
  month: string;
  /** null while loading. */
  totals: MonthHours | null;
  isError: boolean;
  onRetry: () => void;
}) {
  const days = (n: number, one: string, many: string) => (n ? `${n} ${n > 1 ? many : one}` : "");
  const off = t ? [days(t.leaveDays, "leave", "leaves"), days(t.holidays, "holiday", "holidays")].filter(Boolean).join(", ") : "";
  const figures: Array<[label: string, value: string, note?: string]> = [
    ["Working days", t ? String(t.workingDays) : "–", off],
    ["Expected", t ? shortHours(t.expected) : "–"],
    ["Logged", t ? shortHours(t.logged) : "–", t?.expected ? `${t.pct}%` : ""],
    ["Remaining", t ? shortHours(t.remaining) : "–"],
    ...(t && t.extra > 0 ? [["Extra", `+${shortHours(t.extra)}`] as [string, string]] : []),
  ];
  const [text, dot] = STATUS_TONE[t?.status.tone ?? "muted"];
  return (
    <section aria-label={`${who}, ${month}`} aria-busy={!t && !isError} className="shrink-0 border-t border-border bg-background px-3 py-2.5 md:px-4">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-4 xl:gap-8">
        <div className="flex min-w-0 items-baseline justify-between gap-3 lg:block lg:w-36 lg:shrink-0">
          <h2 className="truncate text-[13px] font-medium text-foreground">{who}</h2>
          <p className="shrink-0 text-xs text-muted-foreground">{month}</p>
        </div>
        {isError ? (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            Could not load the hours.
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <dl className={cn("grid flex-1 grid-cols-2 gap-x-4 gap-y-2", figures.length > 4 ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
              {figures.map(([label, value, note]) => (
                <div key={label} title={note || undefined} className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">{label}</dt>
                  <dd className={cn("flex items-baseline gap-1.5 text-sm font-semibold tabular-nums", label === "Extra" ? "text-amber-400" : "text-foreground")}>
                    {value}
                    {note && <span className={cn("truncate text-[11px] font-normal text-muted-foreground", figures.length > 4 && "lg:max-xl:hidden")}>{note}</span>}
                  </dd>
                </div>
              ))}
            </dl>
            <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium lg:min-w-24 lg:justify-end", text)}>
              <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
              {t ? t.status.label : "Loading…"}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
