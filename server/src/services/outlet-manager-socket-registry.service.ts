import type { FastifyInstance } from "fastify";

export function managerSocketSetKey(outletId: string): string {
  return `outlet:${outletId}:manager_sockets`;
}

export async function registerManagerSocket(
  app: FastifyInstance,
  outletId: string,
  socketId: string,
): Promise<void> {
  await app.redis.sadd(managerSocketSetKey(outletId), socketId);
}

export async function unregisterManagerSocket(
  app: FastifyInstance,
  outletId: string,
  socketId: string,
): Promise<void> {
  await app.redis.srem(managerSocketSetKey(outletId), socketId);
}
