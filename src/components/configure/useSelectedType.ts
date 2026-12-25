import { useEffect, useState } from "react";
import { toast } from "sonner";
import { workItemTypesService } from "@/services/work-item-types";
import type { WorkItemType } from "@/lib/types";

export type SelectedTypeProps = { typeId?: string; onTypeChange: (id: string) => void };

/** The type picked in the URL, falling back to the first one, so it survives tab switches and reloads. */
export function useSelectedType({ typeId, onTypeChange }: SelectedTypeProps) {
  const [types, setTypes] = useState<WorkItemType[]>([]);
  useEffect(() => {
    workItemTypesService.list(true).then(setTypes).catch((e: Error) => toast.error(e.message));
  }, []);
  const selected = types.find((t) => t.id === typeId)?.id ?? types[0]?.id ?? null;
  return { types, typeId: selected, setTypeId: onTypeChange };
}
