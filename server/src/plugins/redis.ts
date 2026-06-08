import fp from "fastify-plugin";
import Redis from "ioredis";
import { config } from "../config.js";

export const redisPlugin = fp(
  async (fastify) => {
  const redis = new Redis(config.REDIS_URL, {
    lazyConnect: true,
    /**
     * Bounded retries so login does not hang forever when nothing is listening on REDIS_URL.
     * Do not set `enableOfflineQueue: false` with `lazyConnect: true` — the first command runs
     * before the TCP stream is ready and ioredis errors with "Stream isn't writeable".
     */
    maxRetriesPerRequest: 3,
    connectTimeout: 10_000,
    retryStrategy(times) {
      if (times > 20) return null;
      return Math.min(times * 150, 3000);
    },
  });

  redis.on("error", (err) => {
    fastify.log.warn(
      { err: err.message },
      "Redis connection error — is Redis or Memurai running? (check REDIS_URL, e.g. memurai-cli ping)",
    );
  });

  fastify.decorate("redis", redis);

  fastify.addHook("onClose", async () => {
    try {
      await redis.quit();
    } catch {
      redis.disconnect();
    }
  });
},
  { name: "redis" },
);
