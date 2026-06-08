/**
 * Lists registered Fastify routes (method + path) for security review (Sprint 22).
 * Run: pnpm --filter @pos/server exec tsx scripts/audit-routes.ts
 */
import { buildApp } from "../src/app.js";

async function main() {
  const app = buildApp();
  await app.ready();
  console.log(app.printRoutes());
  await app.close();
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
