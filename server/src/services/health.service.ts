import type { FastifyInstance } from "fastify";

export async function getHealthStatus(app: FastifyInstance) {
  let db = "down";
  let redis = "down";

  try {
    await app.prisma.$queryRaw`SELECT 1`;
    db = "up";
  } catch {
    db = "down";
  }

  try {
    const pong = await app.redis.ping();
    redis = pong === "PONG" ? "up" : "down";
  } catch {
    redis = "down";
  }

  return {
    status: db === "up" ? "ok" : "degraded",
    services: { db, redis },
    timestamp: new Date().toISOString(),
  };
}
