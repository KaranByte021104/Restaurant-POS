import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { z } from "zod";
import { OrderType } from "@prisma/client";
import { attachOutletContext } from "../../middleware/outletContext.js";
import { requirePermission } from "../../middleware/requirePermission.js";
import {
  createPromoRule,
  listPromoRulesActiveCheck,
  listPromoRulesCached,
  softDeletePromoRule,
  updatePromoRule,
} from "../../services/promo-rules.service.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

const RuleIdParamSchema = z.object({
  id: z.string().uuid(),
});

const PromoRuleBodySchema = z.object({
  name: z.string().min(1),
  ruleType: z.enum(["time_based", "combined", "day_based"]),
  activeDays: z.array(z.number().int().min(0).max(6)).min(1),
  startTime: z.string().optional().nullable(),
  endTime: z.string().optional().nullable(),
  appliesTo: z.enum(["all_items", "category", "specific_items"]),
  categoryIds: z.array(z.string().uuid()).default([]),
  itemIds: z.array(z.string().uuid()).default([]),
  discountType: z.enum(["percentage", "flat"]),
  discountValue: z.number().positive(),
  serviceModeRestriction: z.array(z.nativeEnum(OrderType)).default([]),
  effectiveFrom: z.string().datetime().optional().nullable(),
  effectiveUntil: z.string().datetime().optional().nullable(),
  staffOptInAtOrder: z.boolean().optional(),
  applyMode: z.enum(["per_line", "order_once"]).optional(),
});

const PatchPromoRuleBodySchema = PromoRuleBodySchema.partial().extend({
  status: z.enum(["active", "inactive"]).optional(),
});

export const promoRuleSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => listPromoRulesCached(fastify, request.user as JwtUser),
  );

  fastify.get(
    "/active-check",
    { preHandler: authOutlet(fastify) },
    async (request) => listPromoRulesActiveCheck(fastify, request.user as JwtUser),
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = PromoRuleBodySchema.parse(request.body);
      return createPromoRule(fastify, request.user as JwtUser, body as unknown as Record<string, unknown>);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = RuleIdParamSchema.parse(request.params);
      const body = PatchPromoRuleBodySchema.parse(request.body);
      return updatePromoRule(fastify, request.user as JwtUser, id, body as unknown as Record<string, unknown>);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = RuleIdParamSchema.parse(request.params);
      return softDeletePromoRule(fastify, request.user as JwtUser, id);
    },
  );
};

