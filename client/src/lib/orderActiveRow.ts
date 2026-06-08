import type { ActiveOrderRow, OrderDetailResponse } from "../types/orders";

export function orderDetailToActiveRow(o: OrderDetailResponse): ActiveOrderRow {
  return {
    id: o.id,
    invoiceNumber: o.invoiceNumber,
    serviceMode: o.serviceMode,
    status: o.status,
    tableName: o.table?.name ?? null,
    staffName: o.staff?.fullName ?? null,
    itemCount: o.items.length,
    totalAmount: o.grandTotal,
    createdAt: o.createdAt,
    isOnHold: o.isOnHold,
    holdStartedAt: o.holdStartedAt,
  };
}

export function sortActiveOrdersAsc(rows: ActiveOrderRow[]): ActiveOrderRow[] {
  return [...rows].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}
