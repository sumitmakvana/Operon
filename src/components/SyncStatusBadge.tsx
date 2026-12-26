import { Link } from "@tanstack/react-router";
import { Cloud, CloudOff, Loader2, AlertTriangle } from "lucide-react";
import { useOnlineSync } from "@/hooks/use-online-sync";
import { cn } from "@/lib/utils";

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
      className={cn(
        "flex items-center gap-1.5 rounded-full px-2 h-7 text-[11px] font-medium border transition-colors",
        variant === "offline" && "border-amber-500/30 text-amber-400",
        variant === "failed" && "border-red-500/30 text-red-400",
        variant === "pending" && "border-border text-foreground",
        variant === "ok" && "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <Icon className={cn("h-3 w-3", syncing && "animate-spin")} />
      <span>{label}</span>
    </Link>
  );
}
