import { getIo } from "../plugins/socket.js";

export function emitReservationUpdated(outletId: string, reservation: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit("RESERVATION_UPDATED", {
      outlet_id: outletId,
      reservation,
    });
  } catch {
    /* socket not ready */
  }
}
