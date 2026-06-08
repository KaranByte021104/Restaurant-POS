import type { FastifyServerOptions } from "fastify";
import pino from "pino";
import { config } from "../config.js";

const redactPaths = [
  "req.headers.authorization",
  "body.password",
  "body.pin",
  "body.passwordHash",
  "body.paymentGatewayConfig",
  "body.hsnCode",
];

const pinoRedact = { paths: redactPaths, censor: "[Redacted]" } as const;

/**
 * pino-pretty uses a worker transport; with piped stdout (pnpm / concurrently / IDE
 * terminals) it can hang or never flush — especially on Windows — so the API never
 * reaches `listen()` while the logger blocks.
 *
 * **Pretty logs are opt-in only:** set `POS_PRETTY_LOGS=1` in a real terminal when you want them.
 * Default dev logging is plain Pino (JSON lines), which is safe under concurrently and CI.
 */
const usePrettyDevLogs =
  config.NODE_ENV === "development" &&
  process.stdout.isTTY === true &&
  process.env.POS_PLAIN_LOGS !== "1" &&
  process.env.POS_PRETTY_LOGS === "1";

const baseLevel = config.NODE_ENV === "production" ? "info" : "debug";

/** Process-level logging before `buildApp()` (e.g. `uncaughtException`). */
export function createRootLogger(): pino.Logger {
  return pino({
    level: baseLevel,
    redact: pinoRedact,
  });
}

export const loggerConfig: FastifyServerOptions["logger"] =
  usePrettyDevLogs ?
    {
      level: baseLevel,
      redact: pinoRedact,
      transport: {
        target: "pino-pretty",
        options: { translateTime: "SYS:standard", ignore: "pid,hostname" },
      },
    }
  : {
      level: baseLevel,
      redact: pinoRedact,
    };
