import { getIo } from "../plugins/socket.js";

export function emitMerchantDashboardUpdated(
  merchantId: string,
  payload: { outletId: string; eventType: string },
): void {
  try {
    getIo().to(`merchant:${merchantId}`).emit("DASHBOARD_UPDATED", payload);
  } catch {
    /* socket not ready */
  }
}
