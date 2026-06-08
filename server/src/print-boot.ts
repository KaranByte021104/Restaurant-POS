/**
 * Imported first from `server.ts` so stderr shows progress before the heavy import graph
 * (Fastify, Prisma, etc.). Helps diagnose “stuck after tsx watch” on slow or piped Windows shells.
 */
process.stderr.write(`[POS API] starting (node ${process.version}, ${process.platform})…\n`);
