import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import {
  createAddonGroup,
  listAddonGroups,
  softDeleteAddonGroup,
  updateAddonGroup,
  updateAddonOption,
} from "../../services/menu-addon.service";
import {
  AddonGroupIdParamSchema,
  AddonItemParamsSchema,
  CreateAddonGroupBodySchema,
  PatchAddonGroupBodySchema,
  PatchAddonItemBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const menuAddonGroupRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageMenu")] },
    async (request) => listAddonGroups(fastify, request.user),
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = CreateAddonGroupBodySchema.parse(request.body);
      return createAddonGroup(fastify, request.user, body);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = AddonGroupIdParamSchema.parse(request.params);
      const body = PatchAddonGroupBodySchema.parse(request.body);
      return updateAddonGroup(fastify, request.user, id, body);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = AddonGroupIdParamSchema.parse(request.params);
      return softDeleteAddonGroup(fastify, request.user, id);
    },
  );

  fastify.patch(
    "/:id/items/:itemId",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id, itemId } = AddonItemParamsSchema.parse(request.params);
      const body = PatchAddonItemBodySchema.parse(request.body);
      return updateAddonOption(fastify, request.user, id, itemId, body);
    },
  );
};
