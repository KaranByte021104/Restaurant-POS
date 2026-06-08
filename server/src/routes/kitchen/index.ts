import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import {
  bumpKitchenOrder,
  getKitchenQueue,
  getKotPrintPayload,
  loginKitchenWithPin,
  patchKitchenItemStatus,
  patchKitchenTicketStatus,
  recallKitchenOrder,
} from "../../services/kitchen.service";
import {
  KitchenAuthBodySchema,
  KitchenOrderIdParamSchema,
  KitchenOrderItemIdParamSchema,
  KitchenQueueQuerySchema,
  PatchKitchenItemStatusBodySchema,
  PatchKitchenOrderStatusBodySchema,
  RecallKitchenOrderBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const kitchenRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/auth", async (request) => {
    const body = KitchenAuthBodySchema.parse(request.body);
    return loginKitchenWithPin(fastify, body.kitchenPin, body.outletId);
  });

  const guard = authOutlet(fastify);

  fastify.get(
    "/orders/:id/kot",
    { preHandler: [...guard, requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = KitchenOrderIdParamSchema.parse(request.params);
      return getKotPrintPayload(fastify, request.user, id);
    },
  );

  fastify.get(
    "/queue",
    { preHandler: guard },
    async (request) => {
      const q = KitchenQueueQuerySchema.safeParse(request.query);
      const station = q.success ? q.data.station : undefined;
      return getKitchenQueue(fastify, request.user, station ?? null);
    },
  );

  fastify.patch(
    "/orders/:id/status",
    { preHandler: guard },
    async (request) => {
      const { id } = KitchenOrderIdParamSchema.parse(request.params);
      const body = PatchKitchenOrderStatusBodySchema.parse(request.body);
      return patchKitchenTicketStatus(fastify, request.user, id, body.status);
    },
  );

  fastify.patch(
    "/items/:id/status",
    { preHandler: guard },
    async (request) => {
      const { id } = KitchenOrderItemIdParamSchema.parse(request.params);
      const body = PatchKitchenItemStatusBodySchema.parse(request.body);
      return patchKitchenItemStatus(fastify, request.user, id, body.status);
    },
  );

  fastify.post(
    "/orders/:id/bump",
    { preHandler: guard },
    async (request) => {
      const { id } = KitchenOrderIdParamSchema.parse(request.params);
      return bumpKitchenOrder(fastify, request.user, id);
    },
  );

  fastify.post(
    "/orders/:id/recall",
    { preHandler: guard },
    async (request) => {
      const { id } = KitchenOrderIdParamSchema.parse(request.params);
      const body = RecallKitchenOrderBodySchema.safeParse(request.body);
      return recallKitchenOrder(fastify, request.user, id, body.success ? body.data.reason ?? null : null);
    },
  );
};
