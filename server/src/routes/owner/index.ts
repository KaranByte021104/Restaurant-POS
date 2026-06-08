import type { FastifyPluginAsync } from "fastify";
import { attachMerchantOutlets } from "../../middleware/outletContext.js";
import { requireOwner } from "../../middleware/requireOwner.js";
import { ownerDashboardRoutes } from "./dashboard.js";

export const ownerRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", async (request, reply) => {
    await fastify.authenticate(request, reply);
  });
  fastify.addHook("preHandler", requireOwner);

  fastify.register(async function ownerOutletsScope(instance) {
    instance.addHook("preHandler", attachMerchantOutlets);
    instance.get("/outlets", async (request) => ({
      outlets: (request.outlets ?? []).map((o) => ({
        id: o.id,
        name: o.name,
        code: o.code,
        timezone: o.timezone,
        currency: o.currency,
      })),
    }));
  });

  fastify.register(ownerDashboardRoutes, { prefix: "/dashboard" });
};
