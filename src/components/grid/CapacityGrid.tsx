import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

export type CapacityGridColumn<T> = {
  key: string;
  header: string;
  /** Relative width (CSS fr unit). */
  flex?: number;
  minWidth?: number;
  pinned?: "left";
  hidden?: boolean;
  /** When provided the column header becomes click-to-sort. */
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
  cellClass?: (row: T) => string | undefined;
};

type Props<T> = {
  rows: T[];
  columns: CapacityGridColumn<T>[];
  getRowKey?: (row: T, index: number) => string;
};

export function CapacityGrid<T>({ rows, columns, getRowKey }: Props<T>) {
  const cols = useMemo(() => columns.filter((c) => !c.hidden), [columns]);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const sorted = useMemo(() => {
    const col = sort ? cols.find((c) => c.key === sort.key) : undefined;
    if (!sort || !col?.sortValue) return rows;
    const get = col.sortValue;
    const mul = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = get(a);
      const bv = get(b);
      if (av < bv) return -1 * mul;
      if (av > bv) return 1 * mul;
      return 0;
    });
  }, [rows, cols, sort]);

  const template = cols.map((c) => `minmax(${c.minWidth ?? 100}px, ${c.flex ?? 1}fr)`).join(" ");
  const minTotal = cols.reduce((s, c) => s + (c.minWidth ?? 100), 0);

  const toggleSort = (key: string) =>
    setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null));

  const pinnedClass = (c: CapacityGridColumn<T>) => (c.pinned === "left" ? "sticky left-0 z-10 bg-card" : "");

  return (
    <div role="table" className="text-xs" style={{ minWidth: minTotal }}>
      <div
        role="row"
        className="grid border-b border-border/80 bg-muted/30 text-muted-foreground text-[10px] font-bold uppercase tracking-wider h-10 items-center"
        style={{ gridTemplateColumns: template }}
      >
        {cols.map((c) => {
          const active = sort?.key === c.key;
          return (
            <div
              key={c.key}
              role="columnheader"
              className={`px-3 h-full flex items-center gap-1 ${c.pinned === "left" ? "sticky left-0 z-10 bg-muted" : ""} ${c.sortValue ? "cursor-pointer select-none hover:text-foreground" : ""}`}
              onClick={c.sortValue ? () => toggleSort(c.key) : undefined}
            >
              {c.header}
              {active && (sort!.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
            </div>
          );
        })}
      </div>
      {sorted.map((row, i) => (
        <div
          key={getRowKey ? getRowKey(row, i) : ((row as { profile?: { id?: string } }).profile?.id ?? String(i))}
          role="row"
          className="grid border-b border-border/50 hover:bg-muted/20 transition-colors"
          style={{ gridTemplateColumns: template }}
        >
          {cols.map((c) => (
            <div
              key={c.key}
              role="cell"
              className={`px-3 py-2.5 min-w-0 overflow-hidden ${pinnedClass(c)} ${c.cellClass?.(row) ?? ""}`}
            >
              <div className="w-full min-w-0">{c.render(row)}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
