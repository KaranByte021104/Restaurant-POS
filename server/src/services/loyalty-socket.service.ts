import { getIo } from "../plugins/socket.js";

export function emitLoyaltyTierUpgraded(
  outletId: string,
  payload: { customerId: string; customerName: string; newTier: string; message: string },
) {
  try {
    getIo().to(`outlet:${outletId}`).emit("LOYALTY_TIER_UPGRADED", {
      outlet_id: outletId,
      customer_id: payload.customerId,
      customer_name: payload.customerName,
      new_tier: payload.newTier,
      message: payload.message,
    });
  } catch {
    // socket server may not be ready during tests/startup
  }
}
