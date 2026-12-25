import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { TaskCard } from "@/components/TaskCard";
import { useRealtimeTasks } from "@/hooks/use-realtime-tasks";
import { loadPeopleSafe } from "@/lib/people";
import type { Profile, Task } from "@/lib/types";

export const Route = createFileRoute("/_authenticated/blockers")({
  component: BlockersPage,
});

function BlockersPage() {
  const { user, isManager } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);

  const load = useCallback(async () => {
    const [{ data: t }, p] = await Promise.all([
      supabase.from("tasks").select("*").eq("status", "Blocked").order("blocked_at", { ascending: true }),
      loadPeopleSafe(),
    ]);
    setTasks((t ?? []) as Task[]);
    setProfiles(p);
  }, []);

  useEffect(() => { load(); }, [load]);
  useRealtimeTasks(load, "blockers-rt");

  if (!user) return null;
  const critical = tasks.filter((t) => t.blocked_at && (Date.now() - new Date(t.blocked_at).getTime()) >= 3 * 86400000).length;

  return (
    <div className="max-w-5xl mx-auto px-3 md:px-4 py-4 space-y-3">
      <div>
        <h1 className="text-[15px] font-medium text-[15px] font-medium">Blockers</h1>
        <p className="text-xs text-muted-foreground">
          {tasks.length} blocked task{tasks.length === 1 ? "" : "s"}
          {critical > 0 && <> · <span className="text-priority-high">{critical} critical (3d+)</span></>}
        </p>
      </div>
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {tasks.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            assignee={profiles.find((p) => p.id === t.assigned_to)}
            profiles={profiles}
            userId={user.id}
            canManage={isManager}
            onChanged={load}
            variant="row"
          />
        ))}
        {tasks.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted-foreground">No active blockers.</p>}
      </div>
    </div>
  );
}
