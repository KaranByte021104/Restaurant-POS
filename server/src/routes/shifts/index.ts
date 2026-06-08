import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import {
  closeShift,
  currentShift,
  getShiftSummaryById,
  listShiftHistory,
  openShift,
} from "../../services/shift.service";
import { getShiftReportData } from "../../services/shift-report-data.service.js";
import {
  CloseShiftBodySchema,
  OpenShiftBodySchema,
  ShiftIdParamSchema,
  ShiftListQuerySchema,
  ShiftReportQuerySchema,
} from "./schemas.js";

function authWithOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const shiftRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canOpenShift")] },
    async (request) => {
      const q = ShiftListQuerySchema.parse(request.query);
      return listShiftHistory(fastify, request.user, q);
    },
  );

  fastify.get(
    "/current",
    {
      preHandler: [...authWithOutlet(fastify), requireAnyPermission("canOpenShift", "canTakeOrders")],
    },
    async (request) => currentShift(fastify, request.user),
  );

  fastify.get(
    "/:id/summary",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canCloseShift")] },
    async (request) => {
      const { id } = ShiftIdParamSchema.parse(request.params);
      return getShiftSummaryById(fastify, request.user, id);
    },
  );

  fastify.get(
    "/:id/report",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canCloseShift")] },
    async (request) => {
      const { id } = ShiftIdParamSchema.parse(request.params);
      const q = ShiftReportQuerySchema.parse(request.query);
      return getShiftReportData(fastify, request.user as JwtUser, id, q.page);
    },
  );

  fastify.post(
    "/open",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canOpenShift")] },
    async (request) => {
      const body = OpenShiftBodySchema.parse(request.body);
      return openShift(fastify, request.user, body);
    },
  );

  fastify.post(
    "/close",
    { preHandler: [...authWithOutlet(fastify), requirePermission("canCloseShift")] },
    async (request) => {
      const body = CloseShiftBodySchema.parse(request.body);
      return closeShift(fastify, request.user, body);
    },
  );
};
