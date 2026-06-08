import type { FastifyInstance } from "fastify";

const PREFIX = "invoice:";
const TTL_SECONDS = 24 * 3600;

export function invoiceCacheKey(orderId: string): string {
  return `${PREFIX}${orderId}`;
}

export async function getCachedInvoiceJson(app: FastifyInstance, orderId: string): Promise<string | null> {
  try {
    return await app.redis.get(invoiceCacheKey(orderId));
  } catch {
    return null;
  }
}

export async function setCachedInvoiceJson(app: FastifyInstance, orderId: string, json: string): Promise<void> {
  try {
    await app.redis.set(invoiceCacheKey(orderId), json, "EX", TTL_SECONDS);
  } catch {
    /* Redis optional */
  }
}

export async function invalidateInvoiceCache(app: FastifyInstance, orderId: string): Promise<void> {
  try {
    await app.redis.del(invoiceCacheKey(orderId));
  } catch {
    /* Redis optional */
  }
}
