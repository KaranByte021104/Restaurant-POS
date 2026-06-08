import type { FastifyInstance } from "fastify";
import type { Outlet } from "@prisma/client";

const TTL_SECONDS = 120;
const key = (id: string) => `outlet:${id}`;

export async function getCachedOutlet(app: FastifyInstance, outletId: string): Promise<Outlet | null> {
  try {
    const raw = await app.redis.get(key(outletId));
    if (raw) return JSON.parse(raw) as Outlet;
  } catch {
    /* Redis down — caller falls back to DB */
  }
  return null;
}

export async function setCachedOutlet(app: FastifyInstance, outlet: Outlet): Promise<void> {
  try {
    await app.redis.set(key(outlet.id), JSON.stringify(outlet), "EX", TTL_SECONDS);
  } catch {
    /* ignore */
  }
}

export async function invalidateOutletCache(app: FastifyInstance, outletId: string): Promise<void> {
  try {
    await app.redis.del(key(outletId));
  } catch {
    /* ignore */
  }
}
