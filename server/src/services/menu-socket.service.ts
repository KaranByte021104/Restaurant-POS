import { getIo } from "../plugins/socket.js";

export function emitMenuUpdated(outletId: string) {
  try {
    getIo().to(`outlet:${outletId}`).emit("MENU_UPDATED", { outlet_id: outletId });
  } catch {
    /* socket not ready */
  }
}
