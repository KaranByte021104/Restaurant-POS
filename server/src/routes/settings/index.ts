import type { FastifyPluginAsync } from "fastify";
import { additionalChargeSettingsRoutes } from "./additional-charges.js";
import { customFieldSettingsRoutes } from "./custom-fields.js";
import { loyaltyTierSettingsRoutes } from "./loyalty-tiers.js";
import { outletPreferencesSettingsRoutes } from "./outlet-preferences.js";
import { outletSettingsRoutes } from "./outlets.js";
import { permissionRoutes } from "./permissions.js";
import { promoRuleSettingsRoutes } from "./promo-rules.js";
import { registerSettingsRoutes } from "./registers.js";
import { shopSettingsRoutes } from "./shop.js";
import { staffRoutes } from "./staff.js";
import { taxSettingsRoutes } from "./taxes.js";

export const settingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.register(permissionRoutes);
  fastify.register(shopSettingsRoutes);
  fastify.register(outletPreferencesSettingsRoutes);
  fastify.register(outletSettingsRoutes, { prefix: "/outlets" });
  fastify.register(registerSettingsRoutes, { prefix: "/registers" });
  fastify.register(staffRoutes);
  fastify.register(taxSettingsRoutes, { prefix: "/taxes" });
  fastify.register(additionalChargeSettingsRoutes, { prefix: "/additional-charges" });
  fastify.register(promoRuleSettingsRoutes, { prefix: "/promo-rules" });
  fastify.register(customFieldSettingsRoutes, { prefix: "/custom-fields" });
  fastify.register(loyaltyTierSettingsRoutes);
};