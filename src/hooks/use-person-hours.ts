import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getHolidayDateStr, toLocalISO } from "@/lib/format";
import { dayHours, type DatedLeave, type DayHours } from "@/lib/month-hours";
import { fetchPersonTasksLoggedBetween } from "@/lib/task-window";
import type { HolidayCalendar } from "@/lib/types";
import { loadRulesFrom, loggedByDay, type LoadContext } from "@/lib/workload-rules";
import { workSettingsService } from "@/services/operations";

interface Args {
  /** Whose hours; undefined = not known yet, nothing is requested. */
  userId: string | undefined;
  /** First and last day on screen, YYYY-MM-DD. */
  from: string;
  to: string;
  /** Leaves of everyone. null = still loading. */
  leaves: readonly DatedLeave[] | null;
  holidays: readonly HolidayCalendar[];
}

/** Hours one person logged per day, against what was expected of them. Stays live. */
export function usePersonHours({ userId, from, to, leaves, holidays }: Args) {
  // Moves a running timer forward, and the day over at midnight.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const settings = useQuery({
    queryKey: ["capacity-work-settings"],
    queryFn: () => workSettingsService.get(),
    staleTime: 5 * 60_000,
  });
  const tasks = useQuery({
    queryKey: ["calendar-hours", userId, from, to],
    queryFn: () => fetchPersonTasksLoggedBetween(userId!, from, to, toLocalISO(new Date())),
    enabled: !!userId,
    staleTime: 60_000,
  });

  const { refetch } = tasks;
  useEffect(() => {
    if (!userId) return;
    const on = { event: "*" as const, schema: "public" };
    const ch = supabase
      .channel(`calendar-hours-${userId}`)
      .on("postgres_changes", { ...on, table: "tasks", filter: `assigned_to=eq.${userId}` }, () => void refetch())
      .on("postgres_changes", { ...on, table: "task_worklogs", filter: `user_id=eq.${userId}` }, () => void refetch())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId, refetch]);

  const ctx = useMemo<LoadContext>(
    () => ({
      today: toLocalISO(new Date(nowMs)),
      nowMs,
      rules: loadRulesFrom(settings.data),
      holidays: new Set(holidays.map((h) => getHolidayDateStr(h).slice(0, 10))),
    }),
    [nowMs, settings.data, holidays],
  );
  const byDay = useMemo(
    () => (tasks.data && userId ? (loggedByDay(tasks.data, ctx).get(userId) ?? new Map()) : null),
    [tasks.data, userId, ctx],
  );
  const mine = useMemo(() => leaves?.filter((l) => l.user_id === userId) ?? null, [leaves, userId]);
  const ready = !!byDay && !!mine && !settings.isPending;

  /** null until everything is loaded, so no day is shown as empty by mistake. */
  const hoursFor = useCallback(
    (day: string): DayHours | null => (ready ? dayHours(day, byDay!.get(day), mine!, ctx) : null),
    [ready, byDay, mine, ctx],
  );
  return { hoursFor, ctx, ready, isError: tasks.isError && !tasks.data, retry: refetch };
}
