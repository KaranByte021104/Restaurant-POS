import fp from "fastify-plugin";

export const authMiddleware = fp(async (fastify) => {
  fastify.decorate("authenticate", async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      reply.code(401).send({
        error: "Unauthorized",
        message: "Missing or invalid access token",
        statusCode: 401,
      });
    }
  });
});
