import { OperonSpinner } from "@/components/brand/OperonLoader";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

/** Status icons shared by every toast. The icon is the only part of a toast that carries the type's colour. */
export const toastIcons = {
  success: <CheckCircle2 className="size-[18px] text-[var(--toast-success)]" aria-hidden />,
  error: <AlertCircle className="size-[18px] text-[var(--toast-error)]" aria-hidden />,
  warning: <AlertTriangle className="size-[18px] text-[var(--toast-warning)]" aria-hidden />,
  info: <Info className="size-[18px] text-[var(--toast-info)]" aria-hidden />,
  loading: <OperonSpinner className="size-[18px] text-[var(--toast-info)]" aria-hidden />,
  close: <X className="size-4" aria-hidden />,
};
