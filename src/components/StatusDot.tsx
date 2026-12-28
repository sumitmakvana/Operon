import { cn } from "@/lib/utils";

export type DotTone = "success" | "warning" | "danger" | "neutral";

const TONES: Record<DotTone, string> = {
  success: "bg-[var(--toast-success)]",
  warning: "bg-[var(--toast-warning)]",
  danger: "bg-[var(--toast-error)]",
  neutral: "bg-muted-foreground",
};

/** Tiny status dot: the only coloured part of an otherwise neutral label or pill. */
export function StatusDot({ tone, className }: { tone: DotTone; className?: string }) {
  return <span aria-hidden className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", TONES[tone], className)} />;
}
