import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import type { FastifyInstance } from "fastify";
import { config } from "../config.js";

function isEaddrInUse(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err
    ? (err as NodeJS.ErrnoException).code === "EADDRINUSE"
    : false;
}

function runFreePortScript(port: number): void {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const serverRoot = path.join(here, "..", "..");
  const scriptPath = path.join(serverRoot, "scripts", "free-dev-port.mjs");
  spawnSync(process.execPath, [scriptPath, String(port)], {
    stdio: "inherit",
    env: process.env,
    cwd: serverRoot,
  });
}

/**
 * In development, something else can grab `PORT` between `predev` and `listen`
 * (slow `app.ready()`, another terminal, or Node --watch overlap). Free the port
 * immediately before binding and retry a few times on EADDRINUSE.
 */
export async function listenWithDevPortReset(app: FastifyInstance): Promise<void> {
  const listenOpts = { port: config.PORT, host: "0.0.0.0" as const };

  if (config.NODE_ENV !== "development") {
    await app.listen(listenOpts);
    return;
  }

  const maxAttempts = 8;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    runFreePortScript(config.PORT);
    try {
      await app.listen(listenOpts);
      return;
    } catch (err) {
      if (!isEaddrInUse(err) || attempt === maxAttempts - 1) throw err;
      await sleep(200 + attempt * 75);
    }
  }
}
