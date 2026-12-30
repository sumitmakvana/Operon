import { cn } from "@/lib/utils";
import { OperonMark, step } from "./OperonLogo";

/** For buttons and other tight spots: the four bars of the logo, which stay readable at 12px. */
export function OperonSpinner({
  className,
  "aria-label": label,
}: {
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cn("op-loop h-4 w-4 shrink-0", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path className="op-bar" style={step(0)} d="M3 2h11a2 2 0 0 1 0 4H3Z" />
      <path className="op-bar" style={step(1)} d="M3 7.4h16a2 2 0 0 1 0 4H3Z" />
      <path className="op-bar" style={step(2)} d="M3 12.8h12a2 2 0 0 1 0 4H3Z" />
      <path className="op-bar" style={step(3)} d="M3 18.2h9a2 2 0 0 1 0 4H3Z" />
    </svg>
  );
}

/** For panels, dialogs and pages that are waiting for data. */
export function OperonLoader({
  title,
  detail,
  className,
}: {
  title: string;
  detail?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn("flex flex-col items-center justify-center p-8 text-center", className)}
    >
      <OperonMark motion="loop" className="h-9 w-9 text-foreground" />
      <p className="mt-3 text-xs font-medium text-muted-foreground">{title}</p>
      {detail && <p className="mt-1 max-w-xs text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

/** Shown inside the app frame when a page takes a moment to open. */
export function PageLoader() {
  return <OperonLoader title="Opening page" className="min-h-[60vh]" />;
}
