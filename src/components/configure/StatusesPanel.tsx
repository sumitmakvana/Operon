import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { workflowService, type WorkItemStatus } from "@/services/workflow";
import { supabase } from "@/integrations/supabase/client";
import { TypeSelector } from "./TypeSelector";
import { useSelectedType, type SelectedTypeProps } from "./useSelectedType";
import { PanelHeader, EmptyState, ConfirmAction, NotEnforcedNotice, friendlyError } from "./shared";
import { toast } from "sonner";
import { toKey, isValidKey } from "@/lib/slug";
import { Plus, Pencil, Trash2 } from "lucide-react";

const CATEGORIES = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export function StatusesPanel(props: SelectedTypeProps) {
  const { types, typeId, setTypeId } = useSelectedType(props);
  const [statuses, setStatuses] = useState<WorkItemStatus[]>([]);
  const [editing, setEditing] = useState<WorkItemStatus | null>(null);
  const [open, setOpen] = useState(false);

  const load = async () => {
    if (!typeId) return;
    try { setStatuses(await workflowService.listStatuses(typeId)); }
    catch (e) { toast.error((e as Error).message); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [typeId]);

  const remove = async (s: WorkItemStatus) => {
    const { error } = await supabase.from("work_item_statuses").delete().eq("id", s.id);
    if (error) return toast.error(friendlyError(error));
    toast.success("Deleted"); load();
  };

  return (
    <Card className="p-4 space-y-3">
      <PanelHeader title="Statuses" description="The lifecycle states for each work item type.">
          <TypeSelector types={types} value={typeId} onChange={setTypeId} />
          <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}>
            <DialogTrigger asChild>
              <Button size="sm" disabled={!typeId} onClick={() => setEditing(null)}><Plus className="h-3 w-3 mr-1" />New Status</Button>
            </DialogTrigger>
            {open && <StatusFormDialog editing={editing} typeId={typeId} onSaved={() => { setOpen(false); setEditing(null); load(); }} />}
          </Dialog>
      </PanelHeader>
      <NotEnforcedNotice>
        Task screens currently offer the built-in statuses only (To Do, In Progress, In Review, Blocked, On Hold, Completed).
        A status with a different name is saved here but cannot be picked on a task yet.
      </NotEnforcedNotice>
      <div className="space-y-1">
        {statuses.map((s) => (
          <div key={s.id} className="flex items-center gap-3 border-b border-border/40 py-2 last:border-0">
            <div className="w-2 h-2 rounded-full" style={{ background: s.color ?? "#94a3b8" }} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">{s.label} <span className="text-xs text-muted-foreground">({s.key})</span></div>
              <div className="text-xs text-muted-foreground">
                {CATEGORIES.find((c) => c.value === s.category)?.label}
                {s.is_initial && " · initial"}
                {s.is_terminal && " · terminal"}
              </div>
            </div>
            <Button variant="ghost" size="sm" aria-label={`Edit ${s.label}`} onClick={() => { setEditing(s); setOpen(true); }}><Pencil className="h-3 w-3" /></Button>
            <ConfirmAction
              trigger={<Button variant="ghost" size="sm" aria-label={`Delete ${s.label}`}><Trash2 className="h-3 w-3" /></Button>}
              title={`Delete status "${s.label}"?`}
              description="Its workflow transitions are removed too. A status that tasks are using can't be deleted."
              onConfirm={() => remove(s)}
            />
          </div>
        ))}
        {statuses.length === 0 && <EmptyState title="No statuses yet" hint="Add at least a starting status and a finishing status." />}
      </div>
    </Card>
  );
}

function StatusFormDialog({ editing, typeId, onSaved }: { editing: WorkItemStatus | null; typeId: string | null; onSaved: () => void }) {
  const [form, setForm] = useState({
    key: editing?.key ?? "",
    keyEdited: !!editing,
    label: editing?.label ?? "",
    category: editing?.category ?? "todo",
    color: editing?.color ?? "#94a3b8",
    sort_order: editing?.sort_order ?? 100,
    is_initial: editing?.is_initial ?? false,
    is_terminal: editing?.is_terminal ?? false,
  });

  const onLabelChange = (label: string) => {
    setForm((f) => ({ ...f, label, key: f.keyEdited ? f.key : toKey(label) }));
  };

  const save = async () => {
    if (!typeId) return;
    if (!form.label) return toast.error("Label required");
    if (!isValidKey(form.key)) return toast.error("Invalid internal key");
    const { keyEdited: _ke, ...row } = form;
    const payload = { ...row, type_id: typeId };
    const { error } = editing
      ? await supabase.from("work_item_statuses").update(row as never).eq("id", editing.id)
      : await supabase.from("work_item_statuses").insert(payload as never);
    if (error) return toast.error(friendlyError(error));
    // only one status can be the starting point
    if (form.is_initial) {
      const { error: e2 } = await supabase.from("work_item_statuses")
        .update({ is_initial: false } as never).eq("type_id", typeId).neq("key", form.key);
      if (e2) return toast.error(friendlyError(e2));
    }
    toast.success("Saved"); onSaved();
  };

  return (
    <DialogContent>
      <DialogHeader><DialogTitle>{editing ? "Edit" : "New"} Status</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div>
          <Label>Label</Label>
          <Input value={form.label} onChange={(e) => onLabelChange(e.target.value)} placeholder="e.g. In Progress" autoFocus />
          {form.key && <p className="text-[10px] text-muted-foreground mt-1">Internal key: <code>{form.key}</code></p>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Category</Label>
            <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v as typeof form.category })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Color</Label><Input type="color" value={form.color ?? "#94a3b8"} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-9" /></div>
        </div>
        <div className="grid grid-cols-3 gap-2 items-end">
          <div><Label>Sort order</Label><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={form.is_initial} onCheckedChange={(v) => setForm({ ...form, is_initial: v })} />Initial</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={form.is_terminal} onCheckedChange={(v) => setForm({ ...form, is_terminal: v })} />Terminal</label>
        </div>
      </div>
      <DialogFooter><Button onClick={save}>Save</Button></DialogFooter>
    </DialogContent>
  );
}
