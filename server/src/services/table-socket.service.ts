import { getIo } from "../plugins/socket.js";

export type TableSocketPayload = Record<string, unknown>;

export function emitTableStatusUpdated(outletId: string, table: TableSocketPayload) {
  try {
    getIo().to(`outlet:${outletId}`).emit("TABLE_STATUS_UPDATED", { outlet_id: outletId, table });
  } catch {
    /* socket not ready */
  }
}

export function emitFloorPlanUpdated(
  outletId: string,
  positions: Array<{ id: string; posX: number; posY: number }>,
) {
  try {
    getIo().to(`outlet:${outletId}`).emit("FLOOR_PLAN_UPDATED", { outlet_id: outletId, positions });
  } catch {
    /* socket not ready */
  }
}
