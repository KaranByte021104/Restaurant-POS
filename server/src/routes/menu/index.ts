import type { FastifyPluginAsync } from "fastify";
import { menuAddonGroupRoutes } from "./addon-groups.js";
import { menuCacheRoutes } from "./cache.js";
import { menuCategoriesRoutes } from "./categories.js";
import { menuItemsRoutes } from "./items.js";
import { menuItemSchedulesRoutes } from "./schedules.js";
import { menuTaxGroupsRoutes } from "./tax-groups.js";
import { menuItemImageRoutes } from "./item-image.js";

export const menuRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.register(menuItemImageRoutes);
  fastify.register(menuCategoriesRoutes, { prefix: "/categories" });
  fastify.register(menuItemsRoutes, { prefix: "/items" });
  fastify.register(menuItemSchedulesRoutes, { prefix: "/items/:itemId/schedules" });
  fastify.register(menuAddonGroupRoutes, { prefix: "/addon-groups" });
  fastify.register(menuTaxGroupsRoutes, { prefix: "/tax-groups" });
  fastify.register(menuCacheRoutes, { prefix: "/cache" });
};
