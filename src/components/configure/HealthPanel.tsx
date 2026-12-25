import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { configHealthService, type HealthFinding, type HealthLevel, type TypeHealth } from "@/services/config-health";
import { ConfigHealthBadge } from "./ConfigHealthBadge";
import { PanelHeader, EmptyState, ListSkeleton } from "./shared";
import { RefreshCw, AlertTriangle, AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

type Panel = NonNullable<HealthFinding["panel"]>;
type Filter = "all" | HealthLevel;

const ORDER: Record<HealthLevel, number> = { error: 0, warning: 1, ok: 2 };

export function HealthPanel({ onNavigate }: { onNavigate?: (panel: Panel, typeId: string) => void }) {
  const [items, setItems] = useState<TypeHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");

  const load = async () => {
    setLoading(true);
    try { setItems(await configHealthService.forAllTypes()); }
    catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  // Disabled types can't be used, so they don't count as blocked.
  const active = items.filter((i) => i.type.active);
  const disabled = items.length - active.length;
  const count = (level: HealthLevel) => active.filter((i) => i.status === level).length;
  const shown = active
    .filter((i) => filter === "all" || i.status === filter)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  const tiles: Array<{ level: HealthLevel; label: string; icon: React.ReactNode }> = [
    { level: "ok", label: "Ready", icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" /> },
    { level: "warning", label: "Warnings", icon: <AlertTriangle className="h-4 w-4 text-amber-600" /> },
    { level: "error", label: "Blocked", icon: <AlertCircle className="h-4 w-4 text-destructive" /> },
  ];

  return (
    <Card className="p-4 space-y-3">
      <PanelHeader title="Configuration health" description="Which work types are ready to use, and what to fix.">
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className={`h-3 w-3 mr-1 ${loading ? "animate-spin" : ""}`} />Refresh
        </Button>
      </PanelHeader>

      <div className="grid grid-cols-3 gap-2">
        {tiles.map((t) => (
          <button
            key={t.level}
            type="button"
            aria-pressed={filter === t.level}
            onClick={() => setFilter(filter === t.level ? "all" : t.level)}
            className={`rounded-md border p-2 flex items-center gap-2 text-left transition-colors hover:bg-muted/50 ${filter === t.level ? "border-primary bg-muted/50" : "border-border/60"}`}
          >
            {t.icon}
            <div className="flex-1">
              <div className="text-xs text-muted-foreground">{t.label}</div>
              <div className="text-lg font-semibold">{loading ? "–" : count(t.level)}</div>
            </div>
          </button>
        ))}
      </div>

      {loading ? <ListSkeleton /> : (
        <div className="space-y-2">
          {shown.map((h) => (
            <div key={h.type.id} className="rounded-md border border-border/60 p-3 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full" style={{ background: h.type.color ?? "#94a3b8" }} />
                  <span className="text-sm font-medium">{h.type.name}</span>
                  <ConfigHealthBadge status={h.status} />
                </div>
                <div className="flex gap-1">
                  {([["status", h.counts.statuses], ["transition", h.counts.transitions], ["field", h.counts.fields], ["chain", h.counts.chains]] as const).map(([k, n]) => (
                    <Badge key={k} variant="secondary" className="text-[10px] font-normal">{n} {k}</Badge>
                  ))}
                </div>
              </div>
              {h.findings.length > 0 && (
                <ul className="space-y-1">
                  {h.findings.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs">
                      {f.level === "error"
                        ? <AlertCircle className="h-3 w-3 shrink-0 text-destructive mt-0.5" />
                        : <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 mt-0.5" />}
                      <div className="flex-1">
                        <div>{f.message}</div>
                        {f.hint && <div className="text-muted-foreground">{f.hint}</div>}
                      </div>
                      {f.panel && onNavigate && (
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" aria-label={`Fix: ${f.message} (${h.type.name})`} onClick={() => onNavigate(f.panel!, h.type.id)}>Fix</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {shown.length === 0 && <EmptyState title={filter === "all" ? "No types defined yet" : "Nothing in this group"} />}
          {disabled > 0 && <p className="text-xs text-muted-foreground">{disabled} disabled type{disabled > 1 ? "s are" : " is"} not shown.</p>}
        </div>
      )}
    </Card>
  );
}
