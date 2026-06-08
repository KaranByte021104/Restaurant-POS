import type { FastifyInstance } from "fastify";
import { ownerDashboardNotify } from "./owner-dashboard-cache.service.js";
import { emitMerchantDashboardUpdated } from "./owner-dashboard-emit.service.js";

export async function notifyOwnerDashboardPayment(
  app: FastifyInstance,
  merchantId: string,
  outletId: string,
): Promise<void> {
  await ownerDashboardNotify(app, merchantId, "payment");
  emitMerchantDashboardUpdated(merchantId, { outletId, eventType: "PAYMENT_COMPLETED" });
}

export async function notifyOwnerDashboardOrderComplete(
  app: FastifyInstance,
  merchantId: string,
  outletId: string,
): Promise<void> {
  await ownerDashboardNotify(app, merchantId, "order_complete");
  emitMerchantDashboardUpdated(merchantId, { outletId, eventType: "ORDER_COMPLETED" });
}

export async function notifyOwnerDashboardOrderCreate(
  app: FastifyInstance,
  merchantId: string,
  outletId: string,
): Promise<void> {
  await ownerDashboardNotify(app, merchantId, "order_create");
  emitMerchantDashboardUpdated(merchantId, { outletId, eventType: "ORDER_CREATED" });
}

export async function notifyOwnerDashboardShift(
  app: FastifyInstance,
  merchantId: string,
  outletId: string,
  eventType: "SHIFT_OPENED" | "SHIFT_CLOSED",
): Promise<void> {
  await ownerDashboardNotify(app, merchantId, "shift");
  emitMerchantDashboardUpdated(merchantId, { outletId, eventType });
}

export async function notifyOwnerDashboardSummary(
  app: FastifyInstance,
  merchantId: string,
  outletId: string,
): Promise<void> {
  await ownerDashboardNotify(app, merchantId, "summary");
  emitMerchantDashboardUpdated(merchantId, { outletId, eventType: "SUMMARY_UPDATED" });
}
