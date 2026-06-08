import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission } from "../../middleware/requirePermission";
import { taxGroupDisplay } from "../../services/menu-item.helpers";
import { ensureStandardGstTaxGroupsForMerchant } from "../../services/taxGroupBootstrap.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const menuTaxGroupsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageMenu")] },
    async (request) => {
      await ensureStandardGstTaxGroupsForMerchant(fastify.prisma, request.user.merchant_id);
      const groups = await fastify.prisma.taxGroup.findMany({
        where: { merchantId: request.user.merchant_id, isActive: true },
        orderBy: { name: "asc" },
      });
      return groups.map((g) => ({
        id: g.id,
        name: g.name,
        rate: taxGroupDisplay(g).rate,
      }));
    },
  );
};
