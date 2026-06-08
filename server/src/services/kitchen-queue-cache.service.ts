import type { FastifyInstance } from "fastify";

const PREFIX = "kitchen:queue";
const TTL_SECONDS = 30;

export function kitchenQueueCacheKey(outletId: string, station: string): string {
  const s = station.trim() || "_default";
  return `${PREFIX}:${outletId}:${encodeURIComponent(s)}`;
}

/** Unfiltered multi-station cache blob */
export function kitchenQueueAllCacheKey(outletId: string): string {
  return `${PREFIX}:${outletId}:_all`;
}

export async function invalidateKitchenQueueCache(app: FastifyInstance, outletId: string): Promise<void> {
  try {
    const keys = await app.redis.keys(`${PREFIX}:${outletId}:*`);
    if (keys.length) await app.redis.del(...keys);
  } catch {
    /* redis optional */
  }
}

export async function getKitchenQueueCacheJson(
  app: FastifyInstance,
  key: string,
): Promise<string | null> {
  try {
    return await app.redis.get(key);
  } catch {
    return null;
  }
}

export async function setKitchenQueueCacheJson(
  app: FastifyInstance,
  key: string,
  value: unknown,
): Promise<void> {
  try {
    await app.redis.set(key, JSON.stringify(value), "EX", TTL_SECONDS);
  } catch {
    /* redis optional */
  }
}
