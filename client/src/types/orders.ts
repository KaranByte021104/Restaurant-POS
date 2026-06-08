export type OrderServiceMode = "dine_in" | "takeaway" | "delivery";

export type PromoAppliedSummary = {
  promoRuleId: string;
  name: string;
  amount: number;
};

export type OrderDetailResponse = {
  id: string;
  invoiceNumber: number;
  serviceMode: OrderServiceMode;
  status: string;
  notes: string | null;
  isOnHold: boolean;
  holdStartedAt: string | null;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  /** Present from Sprint 7+ API; default in UI if missing. */
  tipAmount?: number;
  gstInvoiceNumber?: string | null;
  billedAt?: string | null;
  /** Waiter-selected staff-opt-in promo ids for this order. */
  staffPromoPickIds?: string[];
  createdAt: string;
  updatedAt: string;
  table: { id: string; name: string } | null;
  staff: { id: string; fullName: string } | null;
  customer: {
    id: string;
    fullName: string;
    phone: string;
    gstin: string | null;
    loyaltyTier?: string | null;
    loyaltyPoints?: number | null;
  } | null;
  items: OrderItemLine[];
  kitchenTickets: Array<{
    id: string;
    station: string | null;
    status: string;
    assignedTo: string | null;
    createdAt: string;
  }>;
  discounts: Array<{
    id: string;
    label: string;
    amount: number;
    reason: string | null;
    scope: string;
    discountType: string;
    discountValue: number;
    /** Present when discount is from automatic promo rules (Sprint 14). */
    promoRuleId?: string | null;
  }>;
  payments: Array<{
    id: string;
    method: string;
    status: string;
    amount: number;
    paidAt: string | null;
  }>;
  warning?: string;
};

export type OrderItemLine = {
  id: string;
  menuItemId: string;
  menuItemName: string;
  variantId: string | null;
  variantName: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  notes: string | null;
  course: string | null;
  kdsStatus: string;
  firedAt?: string | null;
  addons: Array<{ id: string; addonOptionId: string; name: string; unitPrice: number }>;
  kitchenTicket: { id: string; station: string | null; status: string } | null;
};

/** Row from `GET /orders/active` */
export type ActiveOrderRow = {
  id: string;
  invoiceNumber: number;
  serviceMode: OrderServiceMode;
  status: string;
  tableName: string | null;
  staffName: string | null;
  itemCount: number;
  totalAmount: number;
  createdAt: string;
  isOnHold: boolean;
  holdStartedAt: string | null;
};

export type CreateOrderPayload = {
  serviceMode: OrderServiceMode;
  tableId?: string | null;
  customerId?: string | null;
  notes?: string | null;
  /** Sprint 14 — keyed by outlet custom field id */
  customFieldValues?: Record<string, string | number | boolean>;
  staffSelectedPromoRuleIds?: string[];
  items: Array<{
    menuItemId: string;
    variantId?: string | null;
    quantity: number;
    addons?: string[];
    notes?: string | null;
    course?: string | null;
  }>;
};

/** Create / add-items responses may include automatic promos (Sprint 14). */
export type OrderWriteResponse = OrderDetailResponse & {
  promoApplied?: PromoAppliedSummary[];
};
