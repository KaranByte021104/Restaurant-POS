/**
 * Mirrors `@pos/shared` `OrderLifecycleSnapshot` for audit metadata.
 * Keep both in sync when changing shape.
 */
export type OrderLifecycleSnapshot = {
  orderId: string;
  orderNo: number;
  status: string;
  serviceMode: string;
  isOnHold: boolean;
  holdStartedAt: string | null;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  tableId: string | null;
  items: Array<{
    id: string;
    menuItemId: string;
    menuItemName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    kdsStatus: string;
    course: string | null;
  }>;
};
