import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { MISSING_HOURS_MESSAGE } from "@/lib/completion-hours";
import { USE_SHARED_HOURS_RULE } from "@/lib/task-reporting-config";
import {
  listMyUnloggedTasksFn,
  logMyUnloggedHoursFn,
  type UnloggedTask,
} from "@/services/unlogged-hours.functions";

/** Header button and drawer for your own unlogged tasks. Renders nothing when there are none. */
export function UnloggedHoursDrawer({ userId }: { userId: string }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: tasks = [], refetch } = useQuery({
    queryKey: ["my-unlogged", userId],
    queryFn: async () => ((await listMyUnloggedTasksFn()) ?? []) as UnloggedTask[],
    enabled: USE_SHARED_HOURS_RULE,
    staleTime: 60_000,
  });
  useRealtimeRefresh(["tasks"], () => void refetch(), "my-unlogged-rt");

  if (!USE_SHARED_HOURS_RULE || !tasks.length) return null;

  const saved = () => {
    void refetch();
    for (const key of ["calendar-hours", "capacity-logged"]) void client.invalidateQueries({ queryKey: [key] });
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-8 gap-1.5 rounded-full border-amber-500/40 text-xs text-amber-400"
      >
        <Clock className="h-3.5 w-3.5" />
        Pending / Unlogged ({tasks.length})
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Pending / Unlogged</SheetTitle>
            <SheetDescription>Your completed tasks that have no hours yet.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-2">
            {tasks.map((t) => (
              <Row key={t.id} task={t} onSaved={saved} />
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function Row({ task, onSaved }: { task: UnloggedTask; onSaved: () => void }) {
  const [hours, setHours] = useState("");
  const [noHours, setNoHours] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const value = noHours ? 0 : Number(hours || 0);
    if (!noHours && !(value > 0 && value <= 24)) return void toast.error(MISSING_HOURS_MESSAGE);
    setBusy(true);
    try {
      await logMyUnloggedHoursFn({ data: { taskId: task.id, hours: value, noHours } });
      toast.success(`${task.task_code ?? "Task"} saved`);
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-border p-2.5">
      <div className="text-xs">
        <span className="font-mono font-semibold text-primary">{task.task_code}</span>{" "}
        <span className="text-muted-foreground">{task.day}</span>
        <div className="truncate text-foreground">{task.task_name}</div>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={0}
          max={24}
          step={0.25}
          placeholder="Hours"
          aria-label={`Hours for ${task.task_code}`}
          value={hours}
          disabled={busy || noHours}
          onChange={(e) => setHours(e.target.value)}
          className="h-8 w-24 text-xs"
        />
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <input type="checkbox" checked={noHours} onChange={(e) => setNoHours(e.target.checked)} />
          No hours logged
        </label>
        <Button size="sm" className="ml-auto h-8 text-xs" disabled={busy} onClick={save}>
          Save
        </Button>
      </div>
    </div>
  );
}
