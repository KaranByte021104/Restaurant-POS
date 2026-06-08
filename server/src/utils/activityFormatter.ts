type AuditLike = {
  module: string;
  action: string;
  entityId?: string | null;
  metadata?: unknown;
};

function moneyFromMeta(meta: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = meta[k];
    if (typeof v === "number" && Number.isFinite(v)) return `₹${v.toFixed(2)}`;
  }
  return null;
}

/** Human-readable line for owner dashboard recent activity. Unknown actions return a safe generic string. */
export function formatAuditEventDescription(event: AuditLike): string {
  const meta =
    event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
      ? (event.metadata as Record<string, unknown>)
      : {};

  const outletHint =
    typeof meta.outletName === "string"
      ? meta.outletName
      : typeof meta.outlet_name === "string"
        ? meta.outlet_name
        : null;

  const prefix = outletHint ? `[${outletHint}] ` : "";

  switch (`${event.module}:${event.action}`) {
    case "orders:order_created":
      return `${prefix}New order #${meta.orderNo ?? event.entityId ?? "—"}`;
    case "orders:order_status_changed": {
      const to = meta.to;
      const amt = moneyFromMeta(meta, ["grandTotal", "total"]);
      if (to === "completed" && amt) return `${prefix}Order completed — ${amt}`;
      return `${prefix}Order status → ${String(to ?? "updated")}`;
    }
    case "orders:order_split":
      return `${prefix}Order split`;
    case "payments:payment_recorded": {
      const amt = moneyFromMeta(meta, ["amount", "netAmount"]);
      return amt ? `${prefix}Payment recorded — ${amt}` : `${prefix}Payment recorded`;
    }
    case "payments:payment_refunded": {
      const amt = moneyFromMeta(meta, ["amount"]);
      return amt ? `${prefix}Refund — ${amt}` : `${prefix}Refund recorded`;
    }
    case "inventory:stock_adjusted":
      return `${prefix}Stock adjusted`;
    case "inventory:wastage_recorded":
      return `${prefix}Wastage recorded`;
    case "shifts:shift_opened":
      return `${prefix}Shift opened`;
    case "shifts:shift_closed":
      return `${prefix}Shift closed`;
    case "settings:shop_updated":
      return `${prefix}Shop settings updated`;
    case "settings:preferences_updated":
      return `${prefix}Outlet preferences updated`;
    case "settings:role_permissions_updated":
      return `${prefix}Role permissions updated`;
    default:
      if (event.module === "inventory" && String(event.action).includes("alert")) {
        const name = typeof meta.itemName === "string" ? meta.itemName : "item";
        return `${prefix}Inventory alert: ${name}`;
      }
      return `${prefix}${event.module.replace(/_/g, " ")}: ${event.action.replace(/_/g, " ")}`;
  }
}
