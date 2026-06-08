import type { FastifyRequest } from "fastify";
import { config } from "../config.js";

/** Absolute URL for a path under this API (e.g. `/api/v1/files/...`). */
export function publicUrlForPath(request: FastifyRequest, pathname: string): string {
  const proto = (request.headers["x-forwarded-proto"] as string) || "http";
  const host =
    (request.headers["x-forwarded-host"] as string) ||
    (request.headers.host as string) ||
    `127.0.0.1:${config.PORT}`;
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${proto}://${host}${path}`;
}
