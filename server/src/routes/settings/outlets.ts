import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import {
  createOutlet,
  getOutletById,
  getOutletHours,
  listOutlets,
  replaceOutletHours,
  softDeleteOutlet,
  updateOutlet,
} from "../../services/outlet.service";
import {
  CreateOutletBodySchema,
  OutletIdParamSchema,
  PatchOutletBodySchema,
  PutOutletHoursBodySchema,
} from "./schemas.js";

function authWithOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const outletSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => listOutlets(fastify, request.user),
  );

  fastify.post(
    "/",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canViewMultiOutletReports")] },
    async (request) => {
      const body = CreateOutletBodySchema.parse(request.body);
      return createOutlet(fastify, request.user, body);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = OutletIdParamSchema.parse(request.params);
      return getOutletById(fastify, request.user, id);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = OutletIdParamSchema.parse(request.params);
      const body = PatchOutletBodySchema.parse(request.body);
      return updateOutlet(fastify, request.user, id, body as Record<string, unknown>);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canViewMultiOutletReports")] },
    async (request) => {
      const { id } = OutletIdParamSchema.parse(request.params);
      return softDeleteOutlet(fastify, request.user, id);
    },
  );

  fastify.get(
    "/:id/hours",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = OutletIdParamSchema.parse(request.params);
      return getOutletHours(fastify, request.user, id);
    },
  );

  fastify.put(
    "/:id/hours",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = OutletIdParamSchema.parse(request.params);
      const body = PutOutletHoursBodySchema.parse(request.body);
      return replaceOutletHours(fastify, request.user, id, body.days);
    },
  );
};
