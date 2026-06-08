import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from "fastify";
import { ForbiddenError } from "../../utils/errors";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission } from "../../middleware/requirePermission";
import {
  clockIn,
  clockOut,
  getMyTimeClockStatus,
  listClockedInAtOutlet,
} from "../../services/time-clock.service";

function authWithOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

function outletIdFromRequest(request: FastifyRequest): string {
  const id = request.outlet?.id ?? request.user.outlet_id;
  if (!id) throw new ForbiddenError("Outlet context required");
  return id;
}

export const timeClockRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/me",
    { preHandler: authWithOutlet(fastify) },
    async (request) => getMyTimeClockStatus(fastify, request.user, outletIdFromRequest(request)),
  );

  fastify.post(
    "/clock-in",
    { preHandler: authWithOutlet(fastify) },
    async (request) => clockIn(fastify, request.user, outletIdFromRequest(request)),
  );

  fastify.post(
    "/clock-out",
    { preHandler: authWithOutlet(fastify) },
    async (request) => clockOut(fastify, request.user, outletIdFromRequest(request)),
  );

  fastify.get(
    "/on-floor",
    {
      preHandler: [
        ...authWithOutlet(fastify),
        requireAnyPermission("can_manage_staff", "can_view_reports"),
      ],
    },
    async (request) => ({
      items: await listClockedInAtOutlet(fastify, outletIdFromRequest(request)),
    }),
  );
};
