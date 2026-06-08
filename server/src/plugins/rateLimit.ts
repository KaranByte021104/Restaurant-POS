import rateLimit from "@fastify/rate-limit";
import fp from "fastify-plugin";

export const rateLimitPlugin = fp(
  async (fastify) => {
    await fastify.register(rateLimit, {
      global: true,
      max: 200,
      timeWindow: 60_000,
      redis: fastify.redis,
      skipOnError: true,
      errorResponseBuilder: (_req, context) => ({
        error: "TooManyRequestsError",
        message: `Too many requests. Try again in ${context.after}.`,
        statusCode: 429,
      }),
    });
  },
  { dependencies: ["redis"] },
);
