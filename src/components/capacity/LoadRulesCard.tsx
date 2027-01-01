import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { loadRulesFrom } from "@/lib/workload-rules";
import type { WorkSettings } from "@/lib/types";
import { workSettingsService } from "@/services/operations";

/** Settings > Operations: the limits behind "today's load" on Team Capacity. */
export function LoadRulesCard({
  settings,
  onSaved,
}: {
  settings: WorkSettings;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const saved = loadRulesFrom(settings);
  const [full, setFull] = useState(String(saved.fullFromPct));
  const [over, setOver] = useState(String(saved.overloadedAbovePct));
  const [taskHours, setTaskHours] = useState(String(saved.defaultTaskHours));
  const [countLate, setCountLate] = useState(saved.countLateUnstarted);
  const [busy, setBusy] = useState(false);

  const f = Number(full);
  const o = Number(over);
  const t = Number(taskHours);
  const error =
    !Number.isInteger(o) || o < 1 || o > 300
      ? "Overloaded must be a whole number from 1 to 300."
      : !Number.isInteger(f) || f < 1 || f > o
        ? "Full must be a whole number from 1 up to the overloaded limit."
        : taskHours.trim() === "" || !(t >= 0 && t <= 24)
          ? "Hours for a task without planned hours must be from 0 to 24."
          : null;

  const save = async () => {
    setBusy(true);
    try {
      await workSettingsService.update({
        load_full_from_pct: f,
        load_overloaded_above_pct: o,
        default_task_hours: t,
        count_late_unstarted: countLate,
      });
      await queryClient.invalidateQueries({ queryKey: ["capacity-work-settings"] });
      toast.success("Load rules saved");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message || "Could not save the load rules");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold">Today's load rules</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Used on Team Capacity. Load is today's work divided by the hours a person can work today.
          Daily capacity, workdays and office holidays on this page are used too.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="load-full" className="text-xs">
            Full from (%)
          </Label>
          <Input
            id="load-full"
            type="number"
            min="1"
            max="300"
            value={full}
            onChange={(e) => setFull(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="load-over" className="text-xs">
            Overloaded above (%)
          </Label>
          <Input
            id="load-over"
            type="number"
            min="1"
            max="300"
            value={over}
            onChange={(e) => setOver(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="load-default" className="text-xs">
            Task without planned hours (h)
          </Label>
          <Input
            id="load-default"
            type="number"
            step="0.5"
            min="0"
            max="24"
            value={taskHours}
            onChange={(e) => setTaskHours(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-start gap-2.5">
        <Switch
          id="load-late"
          checked={countLate}
          onCheckedChange={setCountLate}
          className="mt-0.5 scale-90"
        />
        <label htmlFor="load-late" className="cursor-pointer text-xs">
          <span className="block text-foreground">Count late tasks that nobody started</span>
          <span className="text-muted-foreground">
            Off: they are shown as "late" beside the load, not inside it.
          </span>
        </label>
      </div>
      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}
      <Button size="sm" onClick={save} disabled={busy || !!error}>
        {busy ? "Saving…" : "Save"}
      </Button>
    </Card>
  );
}
