import type { FastifyInstance, FastifyPluginAsync, FastifyRequest, JwtUser } from "fastify";
import { ForbiddenError, ValidationError } from "../../utils/errors";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import { OrderStatus } from "@prisma/client";
import {
  addOrderItems,
  createOrder,
  deleteOrderItem,
  getOrderDetail,
  linkOrderCustomer,
  listOrders,
  patchOrderItem,
  patchOrderStaffPromoPicks,
  patchOrderStatus,
  unlinkOrderCustomer,
} from "../../services/order.service";
import { listStaffPickablePromoRules } from "../../services/promo-rules.service";
import {
  applyOrderDiscount,
  finaliseOrderBill,
  getInvoicePayload,
  getOrderBillPreview,
  removeOrderDiscount,
  setOrderChargeOverride,
} from "../../services/order-billing.service";
import { buildOrderInvoicePdf } from "../../services/invoice-pdf.service.js";
import { requireOutletId } from "../../utils/outlet-user.js";
import {
  cancelOrder,
  fireCourse,
  holdOrder,
  listActiveOrdersCached,
  mergeOrders,
  splitOrder,
  unholdOrder,
} from "../../services/order-lifecycle.service";
import { outletScopedRateLimitKey } from "../../utils/rate-limit-keys.js";
import {
  AddOrderItemsBodySchema,
  ApplyDiscountBodySchema,
  CancelOrderBodySchema,
  CreateOrderBodySchema,
  PatchStaffPromoPicksBodySchema,
  DeleteOrderItemBodySchema,
  FinaliseBillBodySchema,
  FireCourseBodySchema,
  HoldOrderBodySchema,
  LinkOrderCustomerBodySchema,
  MergeOrdersBodySchema,
  OrderChargeOverrideBodySchema,
  OrderDiscountIdParamSchema,
  OrderIdParamSchema,
  OrderItemIdParamSchema,
  OrderListQuerySchema,
  PatchOrderItemBodySchema,
  PatchOrderStatusBodySchema,
  SplitOrderBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

function outletTimezone(request: { outlet?: { timezone: string } }): string {
  const tz = request.outlet?.timezone;
  if (!tz) throw new ForbiddenError("Outlet timezone missing");
  return tz;
}

const invoicePdfRateLimit = {
  config: {
    rateLimit: {
      max: 10,
      timeWindow: 60_000,
      keyGenerator: (request: FastifyRequest) => outletScopedRateLimitKey(request, "invoice-pdf"),
    },
  },
} as const;

function parseStatusQuery(raw: string | undefined): { statuses?: OrderStatus[]; status?: OrderStatus } {
  if (!raw?.trim()) return {};
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = new Set<string>(Object.values(OrderStatus));
  for (const p of parts) {
    if (!allowed.has(p)) {
      throw new ValidationError(`Invalid order status in filter: ${p}`);
    }
  }
  if (parts.length === 0) return {};
  if (parts.length === 1) return { status: parts[0] as OrderStatus };
  return { statuses: parts as OrderStatus[] };
}

export const ordersRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/active",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      return listActiveOrdersCached(fastify, request.user as JwtUser);
    },
  );

  fastify.get(
    "/staff-pickable-promos",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      return listStaffPickablePromoRules(fastify, request.user as JwtUser);
    },
  );

  fastify.post(
    "/merge",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const body = MergeOrdersBodySchema.parse(request.body);
      return mergeOrders(fastify, request.user as JwtUser, body.sourceOrderId, body.targetOrderId);
    },
  );

  fastify.post(
    "/split",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const body = SplitOrderBodySchema.parse(request.body);
      return splitOrder(fastify, request.user as JwtUser, body.sourceOrderId, body.splitItems);
    },
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const body = CreateOrderBodySchema.parse(request.body);
      return createOrder(fastify, request.user as JwtUser, body, outletTimezone(request));
    },
  );

  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const q = OrderListQuerySchema.parse(request.query);
      const { status, statuses } = parseStatusQuery(q.status);
      return listOrders(fastify, request.user as JwtUser, {
        status,
        statuses,
        serviceMode: q.serviceMode,
        tableId: q.tableId,
        staffId: q.staffId,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        onHold: q.onHold === "true" ? true : q.onHold === "false" ? false : undefined,
        page: q.page,
        pageSize: q.pageSize,
      });
    },
  );

  fastify.get(
    "/:id/bill",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const { id } = OrderIdParamSchema.parse(request.params);
      return getOrderBillPreview(fastify, request.user as JwtUser, id);
    },
  );

  fastify.get(
    "/:id/invoice",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      return getInvoicePayload(fastify, request.user as JwtUser, id);
    },
  );

  fastify.get(
    "/:id/invoice/pdf",
    { ...invoicePdfRateLimit, preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request, reply) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const outletId = requireOutletId(request.user as JwtUser);
      const { buffer, filename } = await buildOrderInvoicePdf(fastify, outletId, id);
      reply.header("Content-Type", "application/pdf");
      reply.header("Content-Disposition", `attachment; filename="${filename}"`);
      return reply.send(buffer);
    },
  );

  fastify.post(
    "/:id/bill/finalise",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = FinaliseBillBodySchema.parse(request.body ?? {});
      return finaliseOrderBill(fastify, request.user as JwtUser, id, body);
    },
  );

  fastify.post(
    "/:id/discount",
    { preHandler: [...authOutlet(fastify), requirePermission("can_apply_discount")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = ApplyDiscountBodySchema.parse(request.body);
      return applyOrderDiscount(fastify, request.user as JwtUser, id, body);
    },
  );

  fastify.delete(
    "/:id/discounts/:discountId",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("can_apply_discount", "canTakeOrders")] },
    async (request) => {
      const { id, discountId } = OrderDiscountIdParamSchema.parse(request.params);
      return removeOrderDiscount(fastify, request.user as JwtUser, id, discountId);
    },
  );

  fastify.post(
    "/:id/charges",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = OrderChargeOverrideBodySchema.parse(request.body);
      return setOrderChargeOverride(fastify, request.user as JwtUser, id, body);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      return getOrderDetail(fastify, request.user as JwtUser, id);
    },
  );

  fastify.post(
    "/:id/link-customer",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = LinkOrderCustomerBodySchema.parse(request.body);
      return linkOrderCustomer(fastify, request.user as JwtUser, id, body.customerId);
    },
  );

  fastify.post(
    "/:id/unlink-customer",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      return unlinkOrderCustomer(fastify, request.user as JwtUser, id);
    },
  );

  fastify.post(
    "/:id/items",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = AddOrderItemsBodySchema.parse(request.body);
      return addOrderItems(fastify, request.user as JwtUser, id, body.items, outletTimezone(request), {
        staffSelectedPromoRuleIds: body.staffSelectedPromoRuleIds,
      });
    },
  );

  fastify.patch(
    "/:id/staff-promo-picks",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = PatchStaffPromoPicksBodySchema.parse(request.body);
      return patchOrderStaffPromoPicks(
        fastify,
        request.user as JwtUser,
        id,
        body.staffSelectedPromoRuleIds,
        outletTimezone(request),
      );
    },
  );

  fastify.patch(
    "/:id/items/:itemId",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id, itemId } = OrderItemIdParamSchema.parse(request.params);
      const body = PatchOrderItemBodySchema.parse(request.body);
      return patchOrderItem(fastify, request.user as JwtUser, id, itemId, body, outletTimezone(request));
    },
  );

  fastify.delete(
    "/:id/items/:itemId",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id, itemId } = OrderItemIdParamSchema.parse(request.params);
      const body = DeleteOrderItemBodySchema.parse(request.body ?? {});
      return deleteOrderItem(
        fastify,
        request.user as JwtUser,
        id,
        itemId,
        body.reason,
        outletTimezone(request),
      );
    },
  );

  fastify.patch(
    "/:id/status",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = PatchOrderStatusBodySchema.parse(request.body);
      return patchOrderStatus(fastify, request.user as JwtUser, id, body.status);
    },
  );

  fastify.post(
    "/:id/hold",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = HoldOrderBodySchema.parse(request.body ?? {});
      return holdOrder(fastify, request.user as JwtUser, id, body.reason);
    },
  );

  fastify.post(
    "/:id/unhold",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      return unholdOrder(fastify, request.user as JwtUser, id);
    },
  );

  fastify.post(
    "/:id/cancel",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = CancelOrderBodySchema.parse(request.body);
      return cancelOrder(fastify, request.user as JwtUser, id, {
        reason: body.reason,
        authorizedBy: body.authorizedBy,
      });
    },
  );

  fastify.post(
    "/:id/fire",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request) => {
      const { id } = OrderIdParamSchema.parse(request.params);
      const body = FireCourseBodySchema.parse(request.body);
      return fireCourse(fastify, request.user as JwtUser, id, body.course);
    },
  );
};
