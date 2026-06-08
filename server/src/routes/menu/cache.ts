import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { ForbiddenError } from "../../utils/errors";
import { attachOutletContext } from "../../middleware/outletContext";
import { warmMenuCaches } from "../../services/menu-item.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const menuCacheRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/warm",
    { preHandler: [...authOutlet(fastify)] },
    async (request) => {
      if (request.user.role !== "owner") {
        throw new ForbiddenError("Only the owner can warm menu caches");
      }
      if (!request.user.outlet_id) {
        throw new ForbiddenError("Outlet context required");
      }
      const tz = request.outlet?.timezone;
      if (!tz) throw new ForbiddenError("Outlet timezone missing");
      return warmMenuCaches(fastify, request.user.outlet_id, tz);
    },
  );
};
