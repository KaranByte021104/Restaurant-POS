import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import {
  createTaxGroupSetting,
  listTaxGroupsForOutletSettings,
  softDeleteTaxGroupSetting,
  updateTaxGroupSetting,
} from "../../services/tax-groups-settings.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

const TaxGroupIdParamSchema = z.object({
  id: z.string().uuid(),
});

const PostTaxGroupBodySchema = z.object({
  name: z.string().min(1),
  cgstRate: z.number().nonnegative(),
  sgstRate: z.number().nonnegative(),
  igstRate: z.number().nonnegative(),
  isInclusive: z.boolean(),
  /** Sprint 18 — optional HSN (validated in service). */
  hsnCode: z.string().max(8).optional().nullable(),
});

const PatchTaxGroupBodySchema = PostTaxGroupBodySchema.partial().extend({
  isActive: z.boolean().optional(),
  hsnCode: z.string().max(8).optional().nullable(),
});

export const taxSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => listTaxGroupsForOutletSettings(fastify, request.user),
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = PostTaxGroupBodySchema.parse(request.body);
      return createTaxGroupSetting(fastify, request.user, body);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = TaxGroupIdParamSchema.parse(request.params);
      const body = PatchTaxGroupBodySchema.parse(request.body);
      return updateTaxGroupSetting(fastify, request.user, id, body);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = TaxGroupIdParamSchema.parse(request.params);
      return softDeleteTaxGroupSetting(fastify, request.user, id);
    },
  );
};
