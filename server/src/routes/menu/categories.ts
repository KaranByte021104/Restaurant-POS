import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import {
  createCategory,
  listCategoryTreeCached,
  reorderCategories,
  softDeleteCategory,
  updateCategory,
} from "../../services/menu-category.service";
import {
  CategoryIdParamSchema,
  CreateCategoryBodySchema,
  PatchCategoryBodySchema,
  ReorderCategoriesBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const menuCategoriesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageMenu")] },
    async (request) => listCategoryTreeCached(fastify, request.user),
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = CreateCategoryBodySchema.parse(request.body);
      return createCategory(fastify, request.user, body);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = CategoryIdParamSchema.parse(request.params);
      const body = PatchCategoryBodySchema.parse(request.body);
      return updateCategory(fastify, request.user, id, body);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = CategoryIdParamSchema.parse(request.params);
      return softDeleteCategory(fastify, request.user, id);
    },
  );

  fastify.post(
    "/:id/reorder",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = CategoryIdParamSchema.parse(request.params);
      const body = ReorderCategoriesBodySchema.parse(request.body);
      return reorderCategories(fastify, request.user, id, body.orders);
    },
  );
};
