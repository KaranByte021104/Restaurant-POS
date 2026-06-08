import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import {
  createItemSchedules,
  deleteItemSchedule,
  listItemSchedules,
  updateItemSchedule,
} from "../../services/menu-schedule.service";
import { CreateScheduleBodySchema, ItemScheduleParamsSchema, PatchScheduleBodySchema, ScheduleIdParamSchema } from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const menuItemSchedulesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageMenu")] },
    async (request) => {
      const { itemId } = ItemScheduleParamsSchema.parse(request.params);
      return listItemSchedules(fastify, request.user, itemId);
    },
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { itemId } = ItemScheduleParamsSchema.parse(request.params);
      const body = CreateScheduleBodySchema.parse(request.body);
      return createItemSchedules(fastify, request.user, itemId, body);
    },
  );

  fastify.patch(
    "/:scheduleId",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { itemId, scheduleId } = ScheduleIdParamSchema.parse(request.params);
      const body = PatchScheduleBodySchema.parse(request.body);
      return updateItemSchedule(fastify, request.user, itemId, scheduleId, body);
    },
  );

  fastify.delete(
    "/:scheduleId",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { itemId, scheduleId } = ScheduleIdParamSchema.parse(request.params);
      return deleteItemSchedule(fastify, request.user, itemId, scheduleId);
    },
  );
};
