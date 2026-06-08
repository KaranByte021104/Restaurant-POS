import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import {
  getSettingsPreferences,
  patchSettingsPreferences,
} from "../../services/outlet-preferences-settings.service";
import { PatchOutletPreferencesBodySchema } from "./schemas.js";

function authOutletPrefs(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext, requirePermission("canManageOutlets")];
}

export const outletPreferencesSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/preferences",
    { preHandler: authOutletPrefs(fastify) },
    async (request) => getSettingsPreferences(fastify, request.user),
  );

  fastify.patch(
    "/preferences",
    { preHandler: authOutletPrefs(fastify) },
    async (request) => {
      const body = PatchOutletPreferencesBodySchema.parse(request.body ?? {});
      return patchSettingsPreferences(fastify, request.user, body as Record<string, unknown>);
    },
  );
};
