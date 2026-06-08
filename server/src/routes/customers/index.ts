import type { FastifyInstance, FastifyPluginAsync, FastifyRequest, JwtUser } from "fastify";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission.js";
import { outletScopedRateLimitKey } from "../../utils/rate-limit-keys.js";
import {
  adjustCustomerLoyalty,
  createCustomer,
  exportCustomersCsv,
  getCustomerDetail,
  listCustomers,
  patchCustomer,
  redeemCustomerLoyalty,
  searchCustomers,
} from "../../services/customer.service.js";
import {
  AdjustLoyaltyBodySchema,
  CreateCustomerBodySchema,
  CustomerIdParamSchema,
  CustomerListQuerySchema,
  CustomerSearchQuerySchema,
  PatchCustomerBodySchema,
  RedeemLoyaltyBodySchema,
} from "./schemas.js";

function auth(fastify: FastifyInstance) {
  return [fastify.authenticate];
}

const customerSearchRateLimit = {
  config: {
    rateLimit: {
      max: 60,
      timeWindow: 60_000,
      keyGenerator: (request: FastifyRequest) => outletScopedRateLimitKey(request, "cust-search"),
    },
  },
} as const;

export const customersRoutes: FastifyPluginAsync = async (fastify) => {
  const canView = [...auth(fastify), requireAnyPermission("can_view_customers", "can_view_reports")];
  const canManage = [...auth(fastify), requireAnyPermission("can_manage_customers", "canManageOutlets")];

  fastify.get(
    "/search",
    { ...customerSearchRateLimit, preHandler: canView },
    async (request) => {
      const q = CustomerSearchQuerySchema.parse(request.query);
      return searchCustomers(fastify, request.user as JwtUser, q.q);
    },
  );

  fastify.get(
    "/export",
    { preHandler: canView },
    async (request, reply) => {
      const q = CustomerListQuerySchema.parse(request.query);
      const csv = await exportCustomersCsv(fastify, request.user as JwtUser, q);
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", "attachment; filename=\"customers.csv\"");
      return reply.send(csv);
    },
  );

  fastify.get(
    "/",
    { preHandler: canView },
    async (request) => {
      const q = CustomerListQuerySchema.parse(request.query);
      return listCustomers(fastify, request.user as JwtUser, q);
    },
  );

  fastify.post(
    "/",
    { preHandler: canManage },
    async (request) => {
      const body = CreateCustomerBodySchema.parse(request.body);
      return createCustomer(fastify, request.user as JwtUser, body);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: canView },
    async (request) => {
      const { id } = CustomerIdParamSchema.parse(request.params);
      return getCustomerDetail(fastify, request.user as JwtUser, id);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: canManage },
    async (request) => {
      const { id } = CustomerIdParamSchema.parse(request.params);
      const body = PatchCustomerBodySchema.parse(request.body);
      return patchCustomer(fastify, request.user as JwtUser, id, body);
    },
  );

  fastify.post(
    "/:id/loyalty/redeem",
    { preHandler: [...auth(fastify), requirePermission("can_process_payment")] },
    async (request) => {
      const { id } = CustomerIdParamSchema.parse(request.params);
      const body = RedeemLoyaltyBodySchema.parse(request.body);
      return redeemCustomerLoyalty(fastify, request.user as JwtUser, id, body);
    },
  );

  fastify.post(
    "/:id/loyalty/adjust",
    { preHandler: [...auth(fastify), requireAnyPermission("can_manage_customers", "canManageOutlets")] },
    async (request) => {
      const { id } = CustomerIdParamSchema.parse(request.params);
      const body = AdjustLoyaltyBodySchema.parse(request.body);
      return adjustCustomerLoyalty(fastify, request.user as JwtUser, id, body);
    },
  );
};
