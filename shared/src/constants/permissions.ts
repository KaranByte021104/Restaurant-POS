/**
 * Canonical permission keys for the role matrix (Settings → Permissions).
 * Routes may still check legacy aliases (e.g. `canTakeOrders`) merged from the same defaults.
 */
export const PERMISSION_KEYS = [
  "can_create_order",
  "can_void_order",
  "can_apply_discount",
  "can_apply_manager_discount",
  "can_process_payment",
  "can_process_refund",
  "can_view_reports",
  "can_view_inventory",
  "can_manage_menu",
  "can_manage_staff",
  "can_manage_settings",
  "can_close_shift",
  "can_transfer_table",
  "can_merge_orders",
  "can_split_orders",
  "can_cancel_order",
  "can_view_customers",
  "can_manage_customers",
  "can_manage_reservations",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/** Matrix row grouping for Settings → Permissions UI (Sprint 15). */
export type PermissionGroupId = "orders" | "payments" | "menu" | "staff" | "customers";

export const PERMISSION_GROUP_ORDER: readonly PermissionGroupId[] = [
  "orders",
  "payments",
  "menu",
  "staff",
  "customers",
] as const;

export const PERMISSION_GROUP_LABELS: Record<PermissionGroupId, string> = {
  orders: "Orders",
  payments: "Payments",
  menu: "Menu & Inventory",
  staff: "Staff & Settings",
  customers: "Customers & CRM",
};

/** Maps each matrix key to its section header row. */
export const PERMISSION_KEY_GROUPS: Record<PermissionKey, PermissionGroupId> = {
  can_create_order: "orders",
  can_void_order: "orders",
  can_apply_discount: "orders",
  can_apply_manager_discount: "orders",
  can_transfer_table: "orders",
  can_merge_orders: "orders",
  can_split_orders: "orders",
  can_cancel_order: "orders",
  can_process_payment: "payments",
  can_process_refund: "payments",
  can_view_reports: "staff",
  can_view_inventory: "menu",
  can_manage_menu: "menu",
  can_manage_staff: "staff",
  can_manage_settings: "staff",
  can_close_shift: "staff",
  can_view_customers: "customers",
  can_manage_customers: "customers",
  can_manage_reservations: "customers",
};

export type PermissionDefinition = {
  key: PermissionKey;
  label: string;
  description: string;
};

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  {
    key: "can_create_order",
    label: "Create orders",
    description: "Take new orders, add items, and send them to the kitchen from POS.",
  },
  {
    key: "can_void_order",
    label: "Void orders",
    description: "Cancel or void orders that should not be billed.",
  },
  {
    key: "can_apply_discount",
    label: "Apply discounts",
    description: "Add manual or line-level discounts within normal policy limits.",
  },
  {
    key: "can_apply_manager_discount",
    label: "Large manager discounts",
    description: "Apply percentage discounts above the outlet’s manager threshold.",
  },
  {
    key: "can_process_payment",
    label: "Record payments",
    description: "Take payments and close bills at the register.",
  },
  {
    key: "can_process_refund",
    label: "Process refunds",
    description: "Issue refunds and reversals on completed payments.",
  },
  {
    key: "can_view_reports",
    label: "View reports",
    description: "Open sales, tax, and operational reports for the outlet.",
  },
  {
    key: "can_view_inventory",
    label: "View inventory",
    description: "See stock levels, movements, and inventory screens.",
  },
  {
    key: "can_manage_menu",
    label: "Manage menu",
    description: "Edit categories, items, prices, and menu availability.",
  },
  {
    key: "can_manage_staff",
    label: "Manage staff",
    description: "Invite, edit, and deactivate staff for the outlet.",
  },
  {
    key: "can_manage_settings",
    label: "Manage settings",
    description: "Change outlet configuration, registers, taxes, and preferences.",
  },
  {
    key: "can_close_shift",
    label: "Close shift",
    description: "Close register shifts and submit shift summaries.",
  },
  {
    key: "can_transfer_table",
    label: "Transfer tables",
    description: "Move an open order from one table to another.",
  },
  {
    key: "can_merge_orders",
    label: "Merge orders",
    description: "Combine two open orders into one.",
  },
  {
    key: "can_split_orders",
    label: "Split orders",
    description: "Split one order into separate bills or tickets.",
  },
  {
    key: "can_cancel_order",
    label: "Cancel orders",
    description: "Cancel in-flight orders with an audit trail.",
  },
  {
    key: "can_view_customers",
    label: "View customers",
    description: "See customer list and profiles linked to orders.",
  },
  {
    key: "can_manage_customers",
    label: "Manage customers",
    description: "Create, edit, and merge customer records.",
  },
  {
    key: "can_manage_reservations",
    label: "Manage reservations",
    description: "Create and change table reservations when that module is enabled.",
  },
] as const;
