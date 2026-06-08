import { useQueryClient } from "@tanstack/react-query";
import { useSocketEvent } from "../../hooks/useSocketEvent";
import { queryKeys } from "../../lib/queryKeys";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type OutletScopedPayload = { outlet_id?: string };
type OrderStatusPayload = OutletScopedPayload & { status?: string };

/**
 * Keeps inventory/products pages in sync after order completion.
 * Stock is deducted server-side on completion; this invalidates stale caches client-side.
 */
export function InventoryOrderSync() {
  const queryClient = useQueryClient();
  const outletId = useEffectiveOutletId();

  const refreshStockAndProducts = () => {
    if (!outletId) return;
    void queryClient.invalidateQueries({ queryKey: ["inventory"] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
  };

  useSocketEvent<OutletScopedPayload>("PAYMENT_COMPLETED", (payload) => {
    if (!outletId) return;
    if (payload?.outlet_id && payload.outlet_id !== outletId) return;
    refreshStockAndProducts();
  });

  useSocketEvent<OrderStatusPayload>("ORDER_STATUS_UPDATED", (payload) => {
    if (!outletId) return;
    if (payload?.outlet_id && payload.outlet_id !== outletId) return;
    if (payload?.status !== "completed") return;
    refreshStockAndProducts();
  });

  return null;
}
