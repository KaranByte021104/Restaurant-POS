import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { usePermission } from "../../hooks/usePermission";
import { orderDetailToActiveRow, sortActiveOrdersAsc } from "../../lib/orderActiveRow";
import { queryKeys } from "../../lib/queryKeys";
import { useOutletSocket } from "../../providers/SocketProvider";
import { useAuthStore } from "../../stores/auth";
import type { ActiveOrderRow, OrderDetailResponse } from "../../types/orders";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const TERMINAL = new Set(["billed", "completed", "cancelled"]);

type StatusPayload = {
  outlet_id: string;
  orderId: string;
  status: string;
  subtotal: number;
  grandTotal: number;
  isOnHold: boolean;
  holdStartedAt: string | null;
};

type CreatedPayload = {
  outlet_id: string;
  order: OrderDetailResponse;
};

export function OrdersRealtimeSync() {
  const socket = useOutletSocket();
  const queryClient = useQueryClient();
  const outletId = useEffectiveOutletId();
  const canTakeOrders = usePermission("canTakeOrders");

  useEffect(() => {
    if (!socket || !outletId || !canTakeOrders) return;

    const activeKey = queryKeys.orders.active(outletId);

    const onStatus = (raw: StatusPayload) => {
      if (raw.outlet_id !== outletId) return;

      queryClient.setQueryData(activeKey, (old: ActiveOrderRow[] | undefined) => {
        if (!old) return old;
        if (TERMINAL.has(raw.status)) {
          return old.filter((o) => o.id !== raw.orderId);
        }
        const idx = old.findIndex((o) => o.id === raw.orderId);
        if (idx < 0) {
          void queryClient.invalidateQueries({ queryKey: activeKey });
          return old;
        }
        const next = [...old];
        next[idx] = {
          ...next[idx]!,
          status: raw.status,
          totalAmount: raw.grandTotal,
          isOnHold: raw.isOnHold,
          holdStartedAt: raw.holdStartedAt,
        };
        return sortActiveOrdersAsc(next);
      });

      const detailKey = queryKeys.orders.detail(raw.orderId);
      queryClient.setQueryData(detailKey, (d: OrderDetailResponse | undefined) => {
        if (!d) return d;
        return {
          ...d,
          status: raw.status,
          subtotal: raw.subtotal,
          grandTotal: raw.grandTotal,
          isOnHold: raw.isOnHold,
          holdStartedAt: raw.holdStartedAt,
        };
      });
    };

    const onCreated = (raw: CreatedPayload) => {
      if (raw.outlet_id !== outletId) return;
      const row = orderDetailToActiveRow(raw.order);
      queryClient.setQueryData(activeKey, (old: ActiveOrderRow[] | undefined) => {
        if (!old?.length) return sortActiveOrdersAsc([row]);
        if (old.some((o) => o.id === row.id)) return sortActiveOrdersAsc([...old]);
        return sortActiveOrdersAsc([...old, row]);
      });
    };

    socket.on("ORDER_STATUS_UPDATED", onStatus);
    socket.on("ORDER_CREATED", onCreated);
    return () => {
      socket.off("ORDER_STATUS_UPDATED", onStatus);
      socket.off("ORDER_CREATED", onCreated);
    };
  }, [socket, outletId, canTakeOrders, queryClient]);

  return null;
}
