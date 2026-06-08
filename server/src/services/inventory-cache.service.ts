import type { FastifyInstance } from "fastify";

const PREFIX = "inventory:items:";
const TTL_SEC = 120;

export function inventoryItemsCacheKey(outletId: string): string {
  return `${PREFIX}${outletId}`;
}

export async function getCachedInventoryItemsList(
  app: FastifyInstance,
  outletId: string,
): Promise<string | null> {
  return app.redis.get(inventoryItemsCacheKey(outletId));
}

export async function setCachedInventoryItemsList(
  app: FastifyInstance,
  outletId: string,
  json: string,
): Promise<void> {
  await app.redis.set(inventoryItemsCacheKey(outletId), json, "EX", TTL_SEC);
}

export async function invalidateInventoryItemsCache(app: FastifyInstance, outletId: string): Promise<void> {
  await app.redis.del(inventoryItemsCacheKey(outletId));
}
