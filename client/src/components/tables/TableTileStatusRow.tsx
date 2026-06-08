import { formatDistanceToNow, parseISO } from "date-fns";
import { cn } from "../../lib/cn";
import { TABLE_STATUS_STYLES } from "../../constants/tableStatus";
import type { TableRow } from "../../types/tables";

type Props = {
  table: TableRow;
  className?: string;
  statusOverride?: TableRow["status"];
  /** `circle`: stacked, centered (for round table tiles). `default`: footer row on rectangular tiles. */
  layout?: "default" | "circle";
};

/** Bottom row: time or "—" on the left, item count or status label on the right — same on floor plan and editor. */
export function TableTileStatusRow({ table, className, statusOverride, layout = "default" }: Props) {
  const status = statusOverride ?? table.status;
  const st = TABLE_STATUS_STYLES[status];
  const ao = table.activeOrder;
  const showOrderMeta = Boolean(ao && status === "occupied");

  const timeLine = showOrderMeta ? formatDistanceToNow(parseISO(ao!.createdAt), { addSuffix: false }) : "—";
  const metaLine = showOrderMeta ? `${ao!.itemCount} items` : st.label;

  if (layout === "circle") {
    return (
      <div
        className={cn(
          "mt-1 flex w-full max-w-full flex-col items-center justify-center gap-0.5 text-center text-[10px] leading-tight text-muted",
          className,
        )}
      >
        <span className="w-full truncate px-0.5">{timeLine}</span>
        <span className="w-full truncate px-0.5 font-medium text-primary/90">{metaLine}</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "mt-auto flex w-full items-end justify-between gap-1.5 pt-2 text-[11px] leading-tight text-muted",
        className,
      )}
    >
      <span className="min-w-0 truncate">{timeLine}</span>
      <span className="shrink-0 text-right">{metaLine}</span>
    </div>
  );
}
