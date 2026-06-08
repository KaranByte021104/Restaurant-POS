import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { z } from "zod";
import { attachOutletContext } from "../middleware/outletContext.js";
import { requirePermission } from "../middleware/requirePermission.js";
import {
  getPaymentSettlement,
  getPaymentsForOrder,
  recordSinglePayment,
  recordSplitPayment,
  recordTipPayment,
  refundPayment,
} from "../services/payment.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

const SinglePaymentBodySchema = z.object({
  orderId: z.string().uuid(),
  paymentMode: z.string(),
  amount: z.number().positive(),
  gatewayReference: z.string().optional().nullable(),
  changeReturned: z.number().optional().nullable(),
  customModeName: z.string().optional().nullable(),
});

const SplitLineSchema = z.object({
  paymentMode: z.string(),
  amount: z.number().positive(),
  gatewayReference: z.string().optional().nullable(),
  changeReturned: z.number().optional().nullable(),
  customModeName: z.string().optional().nullable(),
});

const SplitPaymentBodySchema = z.object({
  orderId: z.string().uuid(),
  payments: z.array(SplitLineSchema).min(1),
});

const TipBodySchema = z.object({
  orderId: z.string().uuid(),
  amount: z.number().positive(),
  attributedTo: z.string().uuid().optional().nullable(),
});

const RefundBodySchema = z.object({
  refundAmount: z.number().positive(),
  refundMode: z.enum(["cash", "original_mode", "store_credit"]),
  reason: z.string().min(1),
  authorizedBy: z.string().uuid(),
});

const SettlementQuerySchema = z.object({
  dateFrom: z.string(),
  dateTo: z.string(),
  registerId: z.string().uuid().optional(),
});

const OrderIdParamSchema = z.object({
  orderId: z.string().uuid(),
});

const PaymentIdParamSchema = z.object({
  paymentId: z.string().uuid(),
});

export const paymentsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const body = SinglePaymentBodySchema.parse(request.body);
      return recordSinglePayment(fastify, request.user as JwtUser, body);
    },
  );

  fastify.post(
    "/split",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const body = SplitPaymentBodySchema.parse(request.body);
      return recordSplitPayment(fastify, request.user as JwtUser, body);
    },
  );

  fastify.post(
    "/tips",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const body = TipBodySchema.parse(request.body);
      return recordTipPayment(fastify, request.user as JwtUser, body);
    },
  );

  fastify.get(
    "/settlement",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const q = SettlementQuerySchema.parse(request.query);
      return getPaymentSettlement(fastify, request.user as JwtUser, {
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        registerId: q.registerId ?? null,
      });
    },
  );

  fastify.get(
    "/:orderId",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { orderId } = OrderIdParamSchema.parse(request.params);
      return getPaymentsForOrder(fastify, request.user as JwtUser, orderId);
    },
  );

  fastify.post(
    "/:paymentId/refund",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { paymentId } = PaymentIdParamSchema.parse(request.params);
      const body = RefundBodySchema.parse(request.body);
      return refundPayment(fastify, request.user as JwtUser, paymentId, body);
    },
  );
};
