import type { FastifyPluginAsync } from "fastify";
import { ForbiddenError } from "../../utils/errors";
import { PatchPermissionsMatrixBodySchema } from "./schemas.js";
import {
  getPermissionsSettingsPayload,
  patchPermissionsMatrixPartial,
} from "../../services/permission.service";

export const permissionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/permissions",
    { preHandler: [fastify.authenticate] },
    async (request) => {
      const payload = await getPermissionsSettingsPayload(fastify, request.user.merchant_id);
      if (request.user.role === "owner") return payload;
      const role = request.user.role;
      return {
        matrix: { [role]: payload.matrix[role] ?? {} },
        permissionDefinitions: payload.permissionDefinitions,
      };
    },
  );

  fastify.patch(
    "/permissions",
    { preHandler: [fastify.authenticate] },
    async (request) => {
      if (request.user.role !== "owner") throw new ForbiddenError("Only owner can update permissions");
      const body = PatchPermissionsMatrixBodySchema.parse(request.body ?? {});
      return patchPermissionsMatrixPartial(
        fastify,
        request.user.merchant_id,
        request.user.staff_id,
        body as Record<string, Record<string, boolean>>,
      );
    },
  );
};
