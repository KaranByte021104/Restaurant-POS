import type { FastifyInstance, JwtUser } from "fastify";
import { enqueueLoyaltyTierReevaluation } from "../jobs/loyalty-tier-revaluate.job.js";
import { writeAuditLog } from "./audit.service.js";
import {
  getMerchantLoyaltyTierConfig,
  invalidateMerchantLoyaltyTierCache,
  replaceMerchantLoyaltyTierConfigRows,
  validateLoyaltyTierInputs,
  type LoyaltyTierInput,
} from "./loyalty-tier-config.service.js";

export async function getLoyaltyTierSettings(app: FastifyInstance, user: JwtUser) {
  return getMerchantLoyaltyTierConfig(app, user.merchant_id);
}

export async function replaceLoyaltyTierSettings(
  app: FastifyInstance,
  user: JwtUser,
  tiers: LoyaltyTierInput[],
) {
  validateLoyaltyTierInputs(tiers);

  const beforeSnapshot = await getMerchantLoyaltyTierConfig(app, user.merchant_id);
  await replaceMerchantLoyaltyTierConfigRows(app, user.merchant_id, tiers);

  await invalidateMerchantLoyaltyTierCache(app, user.merchant_id);
  const afterSnapshot = await getMerchantLoyaltyTierConfig(app, user.merchant_id);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "settings",
    action: "loyalty_tiers_updated",
    entityId: user.merchant_id,
    metadata: {
      before: beforeSnapshot,
      after: afterSnapshot,
    },
  });

  // Tier labels/progress are embedded in cached customer payloads; clear them so profile/list refresh immediately.
  const customerRows = await app.prisma.customer.findMany({
    where: { merchantId: user.merchant_id, isActive: true },
    select: { id: true },
  });
  if (customerRows.length > 0) {
    const detailKeys = customerRows.map((c) => `customer:detail:${c.id}`);
    await app.redis.del(...detailKeys);
  }
  // Search suggestions cache includes tier name/points when loyalty is enabled.
  const searchPrefix = `customer:search:${user.merchant_id}:`;
  const searchKeys: string[] = [];
  let cursor = "0";
  do {
    const [nextCursor, keys] = await app.redis.scan(cursor, "MATCH", `${searchPrefix}*`, "COUNT", 200);
    cursor = nextCursor;
    if (keys.length > 0) searchKeys.push(...keys);
  } while (cursor !== "0");
  if (searchKeys.length > 0) {
    await app.redis.del(...searchKeys);
  }

  const jobId = await enqueueLoyaltyTierReevaluation(app, user.merchant_id);
  return { accepted: true, jobId };
}
