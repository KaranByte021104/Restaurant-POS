import type { FastifyReply, FastifyRequest, JwtUser } from "fastify";
import { ForbiddenError } from "../utils/errors.js";
import { getCachedOutlet, setCachedOutlet } from "../services/outlet-cache.service";

function isKdsScopedJwt(user: JwtUser): boolean {
  return user.kds === true || user.kds_only === true;
}

/** KDS-only JWT may only call `/api/v1/kitchen/*`. */
export function assertNotKitchenOnlyToken(request: FastifyRequest) {
  const raw = request.user;
  if (!raw || typeof raw !== "object") return;
  const user = raw as JwtUser;
  if (!isKdsScopedJwt(user)) return;
  const path = (request.url ?? "").split("?")[0] ?? "";
  if (path.startsWith("/api/v1/kitchen")) return;
  throw new ForbiddenError("This session is limited to kitchen (KDS) APIs.");
}

/**
 * When JWT includes `outlet_id`, load that outlet (Redis → DB), verify merchant + active, attach to `request.outlet`.
 * Skips silently when `outlet_id` is null (e.g. some owner flows).
 */
const ACTIVE_OUTLET_HEADER = "x-active-outlet-id";

export async function attachOutletContext(request: FastifyRequest, _reply: FastifyReply) {
  assertNotKitchenOnlyToken(request);
  const user = request.user as JwtUser | undefined;
  const headerId = request.headers[ACTIVE_OUTLET_HEADER];
  const headerOutlet =
    typeof headerId === "string" && /^[0-9a-f-]{36}$/i.test(headerId.trim()) ? headerId.trim() : null;
  let outletId: string | null = user?.outlet_id ?? null;
  if (user?.role === "owner" && headerOutlet) {
    outletId = headerOutlet;
  }
  if (!outletId) return;

  let row = await getCachedOutlet(request.server, outletId);
  if (!row) {
    row = await request.server.prisma.outlet.findFirst({
      where: { id: outletId, merchantId: request.user.merchant_id, isActive: true },
    });
    if (row) await setCachedOutlet(request.server, row);
  }

  if (!row || row.merchantId !== request.user.merchant_id || !row.isActive) {
    throw new ForbiddenError("Outlet is not available for this account");
  }

  request.outlet = row;
}

/**
 * For `/owner/*` routes: all active outlets for the JWT merchant.
 */
export async function attachMerchantOutlets(request: FastifyRequest, _reply: FastifyReply) {
  assertNotKitchenOnlyToken(request);
  if (request.user.role !== "owner") {
    throw new ForbiddenError("Owner access only");
  }
  const outlets = await request.server.prisma.outlet.findMany({
    where: { merchantId: request.user.merchant_id, isActive: true },
    orderBy: { name: "asc" },
  });
  request.outlets = outlets;
}
