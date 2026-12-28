import { Link } from "@tanstack/react-router";
import { Cloud, CloudOff, Loader2, AlertTriangle } from "lucide-react";
import { useOnlineSync } from "@/hooks/use-online-sync";
import { StatusDot, type DotTone } from "@/components/StatusDot";
import { cn } from "@/lib/utils";

const DOT: Record<"offline" | "failed" | "pending" | "ok", DotTone> = {
  offline: "warning",
  failed: "danger",
  pending: "neutral",
  ok: "success",
};

/**
 * Compact connectivity / sync indicator for the app header.
 * Tap target opens the Sync Center.
 */
export function SyncStatusBadge() {
  const { online, syncing, pending, failed } = useOnlineSync();

  const variant = !online
    ? "offline"
    : failed > 0
    ? "failed"
    : pending > 0 || syncing
    ? "pending"
    : "ok";

  const Icon = !online ? CloudOff : failed > 0 ? AlertTriangle : syncing ? Loader2 : Cloud;
  const label = !online
    ? "Offline"
    : failed > 0
    ? `${failed} failed`
    : syncing
    ? "Syncing"
    : pending > 0
    ? `${pending} pending`
    : "Synced";

  return (
    <Link
      to="/sync"
      aria-label={`Sync status: ${label}`}
      className="flex h-7 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      <Icon className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
      <span>{label}</span>
      <StatusDot tone={DOT[variant]} />
    </Link>
  );
}
