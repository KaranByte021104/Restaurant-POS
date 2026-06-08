import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import {
  assignRegisterDevice,
  createRegister,
  getRegisterDetail,
  listRegisters,
  softDeleteRegister,
  updateRegister,
} from "../../services/register.service";
import {
  AssignRegisterDeviceBodySchema,
  CreateRegisterBodySchema,
  PatchRegisterBodySchema,
  RegisterIdParamSchema,
} from "./schemas.js";

function authWithOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const registerSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [...authWithOutlet(fastify), requireAnyPermission("canManageOutlets", "canOpenShift")],
    },
    async (request) => listRegisters(fastify, request.user),
  );

  fastify.get(
    "/:id",
    {
      preHandler: [...authWithOutlet(fastify), requireAnyPermission("canManageOutlets", "canOpenShift")],
    },
    async (request) => {
      const { id } = RegisterIdParamSchema.parse(request.params);
      return getRegisterDetail(fastify, request.user, id);
    },
  );

  fastify.post(
    "/",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const body = CreateRegisterBodySchema.parse(request.body);
      return createRegister(fastify, request.user, body.register_name);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = RegisterIdParamSchema.parse(request.params);
      const body = PatchRegisterBodySchema.parse(request.body);
      return updateRegister(fastify, request.user, id, body);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = RegisterIdParamSchema.parse(request.params);
      return softDeleteRegister(fastify, request.user, id);
    },
  );

  fastify.post(
    "/:id/assign-device",
    {
      preHandler: [...authWithOutlet(fastify), requireAnyPermission("canManageOutlets", "canOpenShift")],
    },
    async (request) => {
      const { id } = RegisterIdParamSchema.parse(request.params);
      const body = AssignRegisterDeviceBodySchema.parse(request.body ?? {});
      return assignRegisterDevice(fastify, request.user, id, body.deviceIdentifier);
    },
  );
};
