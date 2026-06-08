import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import { createStaff, deleteStaff, getStaffDetail, listStaff, updateStaff } from "../../services/staff.service";
import { CreateStaffBodySchema, StaffIdParamSchema, UpdateStaffBodySchema } from "./schemas.js";

function authWithOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const staffRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/staff",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageStaff")] },
    async (request) => listStaff(fastify, request.user),
  );

  fastify.post(
    "/staff",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageStaff")] },
    async (request) => {
      const body = CreateStaffBodySchema.parse(request.body);
      return createStaff(fastify, request.user, body);
    },
  );

  fastify.get(
    "/staff/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageStaff")] },
    async (request) => {
      const params = StaffIdParamSchema.parse(request.params);
      return getStaffDetail(fastify, request.user, params.id);
    },
  );

  fastify.patch(
    "/staff/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageStaff")] },
    async (request) => {
      const params = StaffIdParamSchema.parse(request.params);
      const body = UpdateStaffBodySchema.parse(request.body);
      return updateStaff(fastify, request.user, params.id, body);
    },
  );

  fastify.delete(
    "/staff/:id",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canManageStaff")] },
    async (request) => {
      const params = StaffIdParamSchema.parse(request.params);
      return deleteStaff(fastify, request.user, params.id);
    },
  );
};