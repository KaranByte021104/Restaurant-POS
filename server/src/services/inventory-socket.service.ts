import type { FastifyInstance } from "fastify";
import { getIo } from "../plugins/socket.js";
import { managerSocketSetKey } from "./outlet-manager-socket-registry.service";

export async function emitInventoryAlertToManagers(
  app: FastifyInstance,
  outletId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    const io = getIo();
    const ids = await app.redis.smembers(managerSocketSetKey(outletId));
    for (const sid of ids) {
      io.to(sid).emit("INVENTORY_ALERT", { outlet_id: outletId, ...payload });
    }
  } catch {
    /* socket/redis optional */
  }
}
