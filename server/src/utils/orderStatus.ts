import type { OrderStatus } from "@prisma/client";

const TERMINAL: OrderStatus[] = ["completed", "cancelled"];

/** Allowed next statuses from each current value (includes legacy `pending` / `accepted`). */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  created: ["sent_to_kitchen", "cancelled"],
  pending: ["sent_to_kitchen", "accepted", "preparing", "cancelled"],
  accepted: ["preparing", "ready", "cancelled"],
  sent_to_kitchen: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["served", "cancelled"],
  served: ["billed", "cancelled"],
  billed: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return TERMINAL.includes(status);
}

export function validateStatusTransition(current: OrderStatus, next: OrderStatus): string | null {
  if (current === next) return "Order is already in this status.";
  const allowed = TRANSITIONS[current];
  if (!allowed || !allowed.includes(next)) {
    return `Invalid status transition: ${current} → ${next}.`;
  }
  return null;
}
