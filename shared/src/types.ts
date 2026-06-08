export type StaffRole = "owner" | "manager" | "cashier" | "waiter" | "kitchen_staff";

export interface Merchant {
  id: string;
  legalName: string;
  email: string;
  phone: string;
  businessType?: string | null;
  pan?: string | null;
  gstin?: string | null;
  logoUrl?: string | null;
  onboardingPhase: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Outlet {
  id: string;
  merchantId: string;
  name: string;
  code: string;
  timezone: string;
  currency: string;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Staff {
  id: string;
  merchantId: string;
  outletId?: string | null;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  pin?: string | null;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftSummary {
  cashOrders: number;
  cardOrders: number;
  upiOrders: number;
  salesTotal: number;
  discountTotal: number;
  taxTotal: number;
}

/** Persisted on `Shift.summary` (JSONB) after shift close — shared API contract */
export interface ShiftSummaryStored {
  cash_orders: number;
  card_orders: number;
  upi_orders: number;
  wallet_orders: number;
  sales_total: number;
  discount_total: number;
  tax_total: number;
  order_count: number;
  cash_variance: number;
  notes?: string | null;
}

export interface Shift {
  id: string;
  outletId: string;
  registerId: string;
  staffId: string;
  openedAt: string;
  closedAt?: string | null;
  openingCash: number;
  closingCash?: number | null;
  status: "open" | "closed";
  summary?: ShiftSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface Register {
  id: string;
  outletId: string;
  name: string;
  serialNumber?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Full outlet preferences row (Sprint 15 — API and `getOutletPreferences` return shape). */
export interface OutletPreferences {
  id: string;
  outletId: string;
  enableKot: boolean;
  enableKotPrint: boolean;
  autoAcceptOnlineOrders: boolean;
  defaultTaxInclusive: boolean;
  dayCloseReminderHour: number;
  activeDays: number[];
  duplicateOrderWindowMinutes: number;
  discountRequiresManager: boolean;
  discountManagerThresholdPercent: number;
  tipEnabled: boolean;
  tipAttribution: "pooled" | "staff_attributed";
  receiptFooterText: string | null;
  loyaltyEnabled: boolean;
  loyaltyEarnRate: number | null;
  loyaltyRedeemRate: number | null;
  loyaltyMinRedeem: number;
  configJson: unknown | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RolePermission {
  id: string;
  merchantId: string;
  role: StaffRole;
  permissions: Record<string, boolean>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Socket.io payloads for `outlet:<outletId>` — KDS / POS. */

export type KotSocketItem = {
  orderItemId: string;
  name: string;
  variantName: string | null;
  addons: string[];
  quantity: number;
  notes: string | null;
  course: string | null;
};

export type KotFiredSocketPayload = {
  orderId: string;
  tableNameOrMode: string;
  serviceMode: string;
  station: string | null;
  items: KotSocketItem[];
  createdAt: string;
  isUrgent: boolean;
};

export type OrderItemStatusUpdatedSocketPayload = {
  kitchenOrderId: string;
  orderId: string;
  newKitchenOrderStatus: string;
  updatedItems: Array<{ orderItemId: string; newStatus: string }>;
  orderIsReady: boolean;
};

export type KdsOrderBumpedSocketPayload = {
  kitchenOrderId: string;
  orderId: string;
  bumpedAt: string;
};

export type KdsOrderRecalledSocketPayload = {
  kitchenOrderId: string;
  orderId: string;
  recalledAt: string;
  reason: string | null;
};

export type KdsSlaBreachedSocketPayload = {
  kitchenOrderId: string;
  orderId: string;
  tableNameOrMode: string;
  breachedAt: string;
  slaMins: number;
};
