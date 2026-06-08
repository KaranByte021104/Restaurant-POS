import fp from "fastify-plugin";
import prismaPkg from "@prisma/client";

// CJS default export: named `import { PrismaClient }` breaks under `"type": "module"` until `prisma generate` has run.
const { PrismaClient } = prismaPkg as typeof import("@prisma/client");

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? [{ emit: "event", level: "query" }] : [],
});

export const prismaPlugin = fp(async (fastify) => {
  // Lazy-connect on first query — avoids crashing dev when Postgres is not up yet.
  // Run: `docker compose up -d` (or `pnpm docker:up` from repo root) before using DB-backed routes.
  fastify.decorate("prisma", prisma);

  if (process.env.NODE_ENV === "development") {
    prisma.$on("query", (e: { duration: number; query: string }) => {
      if (e.duration > 500) {
        fastify.log.warn({ durationMs: e.duration, query: e.query }, "Slow Prisma query");
      }
    });
  }

  fastify.addHook("onClose", async () => {
    await prisma.$disconnect();
  });
});
