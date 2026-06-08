import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import {
  createAdditionalChargeSetting,
  deleteAdditionalChargeSetting,
  listAdditionalChargesSettings,
  updateAdditionalChargeSetting,
} from "../../services/additional-charges-settings.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

const ChargeIdParamSchema = z.object({
  id: z.string().uuid(),
});

const AppliesToSchema = z.enum(["all", "dine_in", "takeaway", "delivery"]);

const PostChargeBodySchema = z.object({
  name: z.string().min(1),
  chargeType: z.enum(["percentage", "flat"]),
  chargeValue: z.number().positive(),
  appliesTo: AppliesToSchema,
  isTaxable: z.boolean(),
  taxGroupId: z.string().uuid().optional().nullable(),
});

const PatchChargeBodySchema = PostChargeBodySchema.partial().extend({
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export const additionalChargeSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => listAdditionalChargesSettings(fastify, request.user),
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = PostChargeBodySchema.parse(request.body);
      return createAdditionalChargeSetting(fastify, request.user, body);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = ChargeIdParamSchema.parse(request.params);
      const body = PatchChargeBodySchema.parse(request.body);
      return updateAdditionalChargeSetting(fastify, request.user, id, body);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = ChargeIdParamSchema.parse(request.params);
      return deleteAdditionalChargeSetting(fastify, request.user, id);
    },
  );
};
