import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext.js";
import { requireAnyPermission } from "../../middleware/requirePermission.js";
import {
  createReservation,
  getNoShowReport,
  getReservationAvailability,
  getReservationCalendar,
  getReservationDetail,
  listReservationsForDate,
  patchReservation,
} from "../../services/reservation.service.js";
import {
  AvailabilityQuerySchema,
  CalendarQuerySchema,
  CreateReservationBodySchema,
  NoShowReportQuerySchema,
  PatchReservationBodySchema,
  ReservationIdParamSchema,
  ReservationListQuerySchema,
  ReservationStatusSchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const reservationsRoutes: FastifyPluginAsync = async (fastify) => {
  const pre = [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageOutlets")];

  fastify.get(
    "/availability",
    { preHandler: pre },
    async (request) => {
      const q = AvailabilityQuerySchema.parse(request.query);
      return getReservationAvailability(fastify, request.user as JwtUser, q);
    },
  );

  fastify.get(
    "/calendar",
    { preHandler: pre },
    async (request) => {
      const q = CalendarQuerySchema.parse(request.query);
      return getReservationCalendar(fastify, request.user as JwtUser, q.month);
    },
  );

  fastify.get(
    "/no-show-report",
    { preHandler: pre },
    async (request) => {
      const q = NoShowReportQuerySchema.parse(request.query);
      return getNoShowReport(fastify, request.user as JwtUser, q);
    },
  );

  fastify.get(
    "/",
    { preHandler: pre },
    async (request) => {
      const q = ReservationListQuerySchema.parse(request.query);
      const status = q.status
        ? q.status
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => ReservationStatusSchema.parse(s))
        : undefined;
      return listReservationsForDate(fastify, request.user as JwtUser, {
        date: q.date,
        status,
        tableId: q.tableId,
      });
    },
  );

  fastify.post(
    "/",
    { preHandler: pre },
    async (request) => {
      const body = CreateReservationBodySchema.parse(request.body);
      return createReservation(fastify, request.user as JwtUser, body);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: pre },
    async (request) => {
      const { id } = ReservationIdParamSchema.parse(request.params);
      return getReservationDetail(fastify, request.user as JwtUser, id);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: pre },
    async (request) => {
      const { id } = ReservationIdParamSchema.parse(request.params);
      const body = PatchReservationBodySchema.parse(request.body);
      return patchReservation(fastify, request.user as JwtUser, id, body);
    },
  );
};
