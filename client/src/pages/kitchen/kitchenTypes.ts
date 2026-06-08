export type KitchenTicketItem = {
  orderItemId: string;
  name: string;
  variantName: string | null;
  addonNames: string[];
  quantity: number;
  notes: string | null;
  course: string | null;
  status: string;
};

export type KitchenTicket = {
  kitchenOrderId: string;
  orderId: string;
  serviceMode: string;
  tableNameOrMode: string;
  station: string | null;
  status: string;
  receivedAt: string;
  readyAt: string | null;
  bumpedAt: string | null;
  maxSlaMins?: number;
  isUrgent: boolean;
  items: KitchenTicketItem[];
};

export type KotSocketPayload = {
  outlet_id?: string;
  orderId: string;
  tableNameOrMode: string;
  serviceMode: string;
  station: string | null;
  items: Array<{
    orderItemId: string;
    name: string;
    variantName: string | null;
    addons: string[];
    quantity: number;
    notes: string | null;
    course: string | null;
  }>;
  createdAt: string;
  isUrgent: boolean;
};

export type OrderItemStatusUpdatedPayload = {
  outlet_id?: string;
  kitchenOrderId: string;
  orderId: string;
  newKitchenOrderStatus: string;
  updatedItems: Array<{ orderItemId: string; newStatus: string }>;
  orderIsReady: boolean;
};

export type KdsOrderBumpedPayload = {
  outlet_id?: string;
  kitchenOrderId: string;
  orderId: string;
  bumpedAt: string;
  reason?: "order_completed" | "manual" | string;
};

export type KdsOrderRecalledPayload = {
  outlet_id?: string;
  kitchenOrderId: string;
  orderId: string;
  recalledAt: string;
  reason: string | null;
};

export type KdsSlaBreachedPayload = {
  outlet_id?: string;
  kitchenOrderId: string;
  orderId: string;
  tableNameOrMode: string;
  breachedAt: string;
  slaMins: number;
};

/** Same envelope as POS `emitOrderStatusUpdated` — KDS refetches queue when bills settle, etc. */
export type OrderStatusUpdatedPayload = {
  outlet_id?: string;
  orderId: string;
  status: string;
  grandTotal?: number;
};

export type BumpedRow = {
  kitchenOrderId: string;
  orderId: string;
  bumpedAt: string;
  tableNameOrMode: string;
  itemNames: string;
};
