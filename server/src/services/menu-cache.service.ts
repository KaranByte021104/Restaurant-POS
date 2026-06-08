import type { FastifyInstance } from "fastify";

export const MENU_CACHE_TTL_SECONDS = 300;

export function menuCategoriesCacheKey(outletId: string) {
  return `menu:categories:${outletId}`;
}

export function menuItemsCacheKey(outletId: string) {
  return `menu:items:${outletId}`;
}

export async function invalidateMenuCaches(app: FastifyInstance, outletId: string) {
  await app.redis.del(menuCategoriesCacheKey(outletId), menuItemsCacheKey(outletId));
}

export async function getCachedJson<T>(app: FastifyInstance, key: string): Promise<T | null> {
  try {
    const raw = await app.redis.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setCachedJson(app: FastifyInstance, key: string, value: unknown) {
  await app.redis.set(key, JSON.stringify(value), "EX", MENU_CACHE_TTL_SECONDS);
}
