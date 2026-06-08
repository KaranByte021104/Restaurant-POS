import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import { ForbiddenError, ValidationError } from "../../utils/errors";
import { getMerchantAccount, patchMerchantAccount } from "../../services/merchant-account.service";
import { getShopSettings, patchShopSettings, saveShopLogo } from "../../services/shop-settings.service";
import { PatchMerchantAccountBodySchema, PatchShopBodySchema } from "./schemas.js";

function authOutletManage(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext, requirePermission("canManageOutlets")];
}

export const shopSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/shop",
    { preHandler: authOutletManage(fastify) },
    async (request) => getShopSettings(fastify, request.user),
  );

  fastify.patch(
    "/shop",
    { preHandler: authOutletManage(fastify) },
    async (request) => {
      const body = PatchShopBodySchema.parse(request.body ?? {});
      return patchShopSettings(fastify, request.user, body as Record<string, unknown>);
    },
  );

  fastify.post(
    "/shop/logo",
    { preHandler: authOutletManage(fastify) },
    async (request) => {
      const file = await request.file();
      if (!file) throw new ValidationError("Missing file upload");
      return saveShopLogo(fastify, request.user, { mimetype: file.mimetype, file: file.file });
    },
  );

  fastify.get(
    "/account",
    { preHandler: [fastify.authenticate] },
    async (request) => {
      if (request.user.role !== "owner") throw new ForbiddenError("Owner only");
      return getMerchantAccount(fastify, request.user);
    },
  );

  fastify.patch(
    "/account",
    { preHandler: [fastify.authenticate] },
    async (request) => {
      if (request.user.role !== "owner") throw new ForbiddenError("Owner only");
      const body = PatchMerchantAccountBodySchema.parse(request.body ?? {});
      return patchMerchantAccount(fastify, request.user, body, request.ip);
    },
  );
};
