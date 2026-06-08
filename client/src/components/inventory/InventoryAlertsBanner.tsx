import { AlertTriangle, Package, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../ui/Button";
import type { InventoryAlertsResponse } from "../../types/inventory";

type Props = {
  data: InventoryAlertsResponse;
  onDismiss: () => void;
  /** When set, expiry tile opens the expiry report slide-over instead of navigating to Items. */
  onOpenExpiryReport?: () => void;
};

export function InventoryAlertsBanner({ data, onDismiss, onOpenExpiryReport }: Props) {
  const navigate = useNavigate();
  const low = data.lowStockAlerts.length;
  const exp = data.expiryAlerts.length;

  return (
    <div
      className="mb-4 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-body text-primary"
      role="status"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-primary">
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" strokeWidth={1.75} aria-hidden />
          Inventory alerts
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onDismiss} aria-label="Dismiss alerts banner">
          <X className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </div>
      <div className="flex flex-wrap gap-4">
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-surface"
          onClick={() => navigate("/app/inventory?lowStock=1")}
        >
          <Package className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden />
          <span>
            <span className="font-semibold text-primary">{low}</span> low stock
            {low > 0 ? <span className="text-muted"> — review reorder levels</span> : null}
          </span>
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-surface"
          onClick={() => {
            if (onOpenExpiryReport) onOpenExpiryReport();
            else navigate("/app/inventory?expiring=1");
          }}
        >
          <AlertTriangle className="h-4 w-4 text-warning" strokeWidth={1.75} aria-hidden />
          <span>
            <span className="font-semibold text-primary">{exp}</span> expiring soon
            {exp > 0 ? <span className="text-muted"> — check batch dates</span> : null}
          </span>
        </button>
      </div>
    </div>
  );
}
