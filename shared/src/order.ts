/**
 * Snapshot of an order for audit `metadata.before_value` on lifecycle actions
 * (hold, cancel, merge, split, course fire). Keep in sync with API order detail shape.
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
