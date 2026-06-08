import { getIo } from "../plugins/socket.js";

export function emitPaymentCompleted(outletId: string, payload: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit("PAYMENT_COMPLETED", { outlet_id: outletId, ...payload });
  } catch {
    /* socket not ready */
  }
}
