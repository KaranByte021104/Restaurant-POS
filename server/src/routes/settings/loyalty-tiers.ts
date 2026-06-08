import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext.js";
import { requireOwnerRole } from "../../middleware/requireOwner.js";
import { requirePermission } from "../../middleware/requirePermission.js";
import {
  getLoyaltyTierSettings,
  replaceLoyaltyTierSettings,
} from "../../services/loyalty-tier-settings.service.js";
import { PutLoyaltyTierConfigBodySchema } from "./schemas.js";

function authLoyaltyTierSettings(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext, requirePermission("can_manage_settings"), requireOwnerRole()];
}

export const loyaltyTierSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/loyalty-tiers",
    { preHandler: authLoyaltyTierSettings(fastify) },
    async (request) => getLoyaltyTierSettings(fastify, request.user),
  );

  fastify.put(
    "/loyalty-tiers",
    { preHandler: authLoyaltyTierSettings(fastify) },
    async (request, reply) => {
      const body = PutLoyaltyTierConfigBodySchema.parse(request.body ?? {});
      const out = await replaceLoyaltyTierSettings(fastify, request.user, body.tiers);
      return reply.code(202).send(out);
    },
  );
};
