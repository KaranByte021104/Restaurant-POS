import type { FastifyRequest, JwtUser } from "fastify";

const ACTIVE_OUTLET_HEADER = "x-active-outlet-id";

/** Stable key for per-outlet rate limits when JWT may omit `outlet_id` (owner + header). */
export function outletScopedRateLimitKey(request: FastifyRequest, prefix: string): string {
  const ip = request.ip;
  const raw = request.user;
  if (!raw || typeof raw !== "object") return `${prefix}:ip:${ip}`;
  const user = raw as JwtUser;
  const headerId = request.headers[ACTIVE_OUTLET_HEADER];
  const headerOutlet =
    typeof headerId === "string" && /^[0-9a-f-]{36}$/i.test(headerId.trim()) ? headerId.trim() : null;
  const outletKey =
    user.outlet_id ?? (user.role === "owner" && headerOutlet ? headerOutlet : null) ?? ip;
  return `${prefix}:m:${user.merchant_id}:o:${outletKey}`;
}
