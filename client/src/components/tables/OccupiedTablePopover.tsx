import { formatDistanceToNow, parseISO } from "date-fns";
import { useEffect, useRef } from "react";
import { Button } from "../ui/Button";
import type { TableRow } from "../../types/tables";

type Props = {
  table: TableRow;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onTransfer: () => void;
  onViewOrder: () => void;
};

export function OccupiedTablePopover({ table, anchorEl, onClose, onTransfer, onViewOrder }: Props) {
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t)) return;
      if (anchorEl?.contains(t)) return;
      onClose();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [anchorEl, onClose]);

  const ao = table.activeOrder;
  if (!ao) return null;

  const rect = anchorEl?.getBoundingClientRect();
  const top = rect ? rect.bottom + 8 : 0;
  const left = rect ? Math.min(rect.left, window.innerWidth - 280) : 0;

  return (
    <div
      ref={popRef}
      className="fixed z-[160] w-72 rounded-xl border border-border bg-card p-4 shadow-xl"
      style={{ top, left: Math.max(8, left) }}
      role="dialog"
    >
      <p className="text-label font-semibold uppercase tracking-wide text-muted">{table.tableName}</p>
      <p className="mt-1 text-body text-primary">
        {ao.itemCount} items · ₹{ao.totalAmount.toFixed(2)}
      </p>
      <p className="mt-1 text-label text-muted">
        {formatDistanceToNow(parseISO(ao.createdAt), { addSuffix: true })}
        {ao.staffName ? ` · ${ao.staffName}` : ""}
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <Button type="button" size="sm" className="w-full" variant="secondary" onClick={onViewOrder}>
          View order
        </Button>
        <Button type="button" size="sm" className="w-full" onClick={onTransfer}>
          Transfer table
        </Button>
      </div>
    </div>
  );
}
