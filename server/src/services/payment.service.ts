import {
  type PaymentMethod,
  type PaymentStatus,
  PaymentMethod as PM,
  PaymentStatus as PS,
  Prisma,
  RefundMode,
} from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { fromPaise, toPaise } from "../utils/money.js";
import { getOrderRemainingBalancePaise, paymentNetCreditTowardOrderPaise } from "./billingService.js";
import { writeAuditLog } from "./audit.service.js";
import { invalidateInvoiceCache } from "./invoice-cache.service.js";
import { assertRegisterShiftOpen, resolveStaffId } from "./order.service.js";
import { invalidateKitchenQueueCache } from "./kitchen-queue-cache.service.js";
import { autoBumpOrderFromPos } from "./kitchen.service.js";
import { emitOrderStatusUpdated, emitKdsOrderBumped } from "./order-socket.service.js";
import { emitPaymentCompleted } from "./payment-socket.service.js";
import { emitSerializedTable, invalidateTablesCache, setTableAvailableInTransaction } from "./table.service.js";
import { applyBOMDeductions } from "./inventory-bom-deduction.service.js";
import { getOutletPreferences } from "./preferences.service.js";
import {
  notifyOwnerDashboardOrderComplete,
  notifyOwnerDashboardPayment,
} from "./owner-dashboard-hooks.service.js";
import { adjustLoyaltyPoints, awardLoyaltyPoints } from "./loyalty.service.js";

const RUPEE_TOLERANCE_PAISE = 100n;

const SETTLED: PaymentStatus[] = [PS.paid, PS.completed];

function assertPaymentMode(m: string): asserts m is PaymentMethod {
  if (!Object.values(PM).includes(m as PM)) {
    throw new ValidationError(`Invalid paymentMode: ${m}`);
  }
}

async function assertAuthorisingManager(app: FastifyInstance, outletId: string, staffId: string): Promise<void> {
  const s = await app.prisma.staff.findFirst({
    where: { id: staffId, outletId, isActive: true },
  });
  if (!s || (s.role !== "manager" && s.role !== "owner")) {
    throw new ForbiddenError("Authorising staff must be a manager or owner for this outlet.");
  }
}

function serializePayment(p: {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: Prisma.Decimal;
  changeReturned: Prisma.Decimal;
  referenceId: string | null;
  customModeName: string | null;
  paidAt: Date | null;
  recordedAt: Date | null;
  isTip: boolean;
  recordedById: string | null;
  tipAttributedToId: string | null;
  createdAt: Date;
  refunds?: { id: string; amount: Prisma.Decimal; refundMode: string; reason: string; createdAt: Date }[];
}) {
  return {
    id: p.id,
    orderId: p.orderId,
    paymentMode: p.method,
    status: p.status,
    amount: Number(p.amount),
    changeReturned: Number(p.changeReturned),
    gatewayReference: p.referenceId,
    customModeName: p.customModeName,
    paidAt: p.paidAt?.toISOString() ?? null,
    recordedAt: p.recordedAt?.toISOString() ?? null,
    isTip: p.isTip,
    recordedById: p.recordedById,
    tipAttributedToId: p.tipAttributedToId,
    createdAt: p.createdAt.toISOString(),
    refunds: (p.refunds ?? []).map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      refundMode: r.refundMode,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export type SinglePaymentBody = {
  orderId: string;
  paymentMode: string;
  amount: number;
  gatewayReference?: string | null;
  changeReturned?: number | null;
  customModeName?: string | null;
};

export async function recordSinglePayment(app: FastifyInstance, user: JwtUser, body: SinglePaymentBody) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  assertPaymentMode(body.paymentMode);
  const method = body.paymentMode as PaymentMethod;
  if (method === PM.custom && !body.customModeName?.trim()) {
    throw new ValidationError("customModeName is required when paymentMode is custom.");
  }

  if (body.amount <= 0) throw new ValidationError("amount must be greater than zero.");

  const order = await app.prisma.order.findFirst({
    where: { id: body.orderId, outletId, isActive: true },
  });
  if (!order) throw new NotFoundError("Order not found");
  if (order.status !== "billed") {
    throw new ValidationError("Payments can only be recorded for orders in billed status.");
  }

  const bal = await getOrderRemainingBalancePaise(app.prisma, body.orderId);
  const remainingPaise = bal.remainingPaise as bigint;
  const grandTotalPaise = bal.grandTotalPaise as bigint;
  if (remainingPaise <= 0n) {
    throw new ValidationError("Order is already fully paid.");
  }

  const tenderPaise = toPaise(body.amount);
  const changePaise = toPaise(body.changeReturned ?? 0);

  if (method !== PM.cash && changePaise !== 0n) {
    throw new ValidationError("changeReturned is only valid for cash payments.");
  }

  let netPaise: bigint;
  if (method === PM.cash) {
    if (tenderPaise <= remainingPaise) {
      if (changePaise !== 0n) {
        throw new ValidationError("changeReturned must be zero when cash tender does not exceed the balance due.");
      }
      netPaise = tenderPaise;
    } else {
      const expectedChange = tenderPaise - remainingPaise;
      if (changePaise !== expectedChange) {
        throw new ValidationError(
          `For cash, changeReturned must equal amount minus remaining balance (${fromPaise(expectedChange).toFixed(2)}).`,
        );
      }
      netPaise = remainingPaise;
    }
  } else {
    netPaise = tenderPaise;
  }

  if (netPaise <= 0n) throw new ValidationError("Net payment toward the order must be greater than zero.");

  const paidSoFar: bigint = grandTotalPaise - remainingPaise;
  if (paidSoFar + netPaise > grandTotalPaise + RUPEE_TOLERANCE_PAISE) {
    throw new ValidationError("Payment would exceed the order total by more than ₹1.00.");
  }

  const now = new Date();
  const recorded = await app.prisma.$transaction(async (tx) => {
    const p = await tx.payment.create({
      data: {
        orderId: body.orderId,
        method,
        status: PS.completed,
        amount: new Prisma.Decimal(fromPaise(tenderPaise).toFixed(2)),
        changeReturned: new Prisma.Decimal(fromPaise(changePaise).toFixed(2)),
        referenceId: body.gatewayReference?.trim() || null,
        customModeName: method === PM.custom ? body.customModeName!.trim() : null,
        paidAt: now,
        recordedAt: now,
        recordedById: staffId,
        isTip: false,
      },
    });

    const after = await getOrderRemainingBalancePaise(tx, body.orderId);
    const fullyPaid = after.remainingPaise <= RUPEE_TOLERANCE_PAISE;

    let newStatus = order.status;
    if (fullyPaid) {
      await tx.order.update({
        where: { id: body.orderId },
        data: { status: "completed" },
      });
      newStatus = "completed";
      if (order.orderType === "dine_in" && order.tableId) {
        await setTableAvailableInTransaction(tx, outletId, order.tableId);
      }
    }

    return { payment: p, newStatus, fullyPaid };
  });

  emitPaymentCompleted(outletId, {
    orderId: body.orderId,
    payment: serializePayment({ ...recorded.payment, refunds: [] }),
  });

  if (recorded.fullyPaid) {
    emitOrderStatusUpdated(outletId, {
      orderId: body.orderId,
      status: recorded.newStatus,
      grandTotal: Number(order.grandTotal),
    });
    if (recorded.newStatus === "completed") {
      await autoBumpOrderFromPos(app, outletId, body.orderId);
    }

    if (order.orderType === "dine_in" && order.tableId) {
      await invalidateTablesCache(app, outletId);
      await emitSerializedTable(app, outletId, order.tableId);
    }
  }

  await invalidateInvoiceCache(app, body.orderId);


  if (recorded.fullyPaid && recorded.newStatus === "completed") {
    try {
      await applyBOMDeductions(app, outletId, user.merchant_id, body.orderId, staffId);
      // Added Sprint 20 loyalty hook
      await awardLoyaltyPoints(app, { orderId: body.orderId, merchantId: user.merchant_id, actorId: staffId });
    } catch (e) {
      app.log.warn({ err: e, orderId: body.orderId }, "applyBOMDeductions after payment failed");
    }
    void notifyOwnerDashboardOrderComplete(app, user.merchant_id, outletId);
  } else {
    void notifyOwnerDashboardPayment(app, user.merchant_id, outletId);
  }

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "payments",
    action: "payment_recorded",
    entityId: recorded.payment.id,
    metadata: {
      orderId: body.orderId,
      paymentMode: method,
      amount: Number(recorded.payment.amount),
      changeReturned: Number(recorded.payment.changeReturned),
    },
  });

  const full = await app.prisma.payment.findUnique({
    where: { id: recorded.payment.id },
    include: { refunds: { where: { isActive: true } } },
  });

  return {
    payment: serializePayment(full!),
    orderStatus: recorded.newStatus,
  };
}

export type SplitPaymentLine = {
  paymentMode: string;
  amount: number;
  gatewayReference?: string | null;
  changeReturned?: number | null;
  customModeName?: string | null;
};

export async function recordSplitPayment(
  app: FastifyInstance,
  user: JwtUser,
  body: { orderId: string; payments: SplitPaymentLine[] },
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  if (!body.payments?.length) {
    throw new ValidationError("payments array must not be empty.");
  }

  const order = await app.prisma.order.findFirst({
    where: { id: body.orderId, outletId, isActive: true },
  });
  if (!order) throw new NotFoundError("Order not found");
  if (order.status !== "billed") {
    throw new ValidationError("Split payments can only be recorded for orders in billed status.");
  }

  const { remainingPaise } = await getOrderRemainingBalancePaise(app.prisma, body.orderId);
  if (remainingPaise <= 0n) {
    throw new ValidationError("Order is already fully paid.");
  }

  let sumNet: bigint = 0n;
  const validated: Array<{
    method: PaymentMethod;
    tenderPaise: bigint;
    changePaise: bigint;
    netPaise: bigint;
    gatewayReference: string | null;
    customModeName: string | null;
  }> = [];

  for (const line of body.payments) {
    assertPaymentMode(line.paymentMode);
    const method = line.paymentMode as PaymentMethod;
    if (method === PM.custom && !line.customModeName?.trim()) {
      throw new ValidationError("customModeName is required when paymentMode is custom.");
    }
    if (line.amount <= 0) throw new ValidationError("Each split amount must be greater than zero.");

    const tenderPaise: bigint = toPaise(line.amount);
    const changePaise: bigint = toPaise(line.changeReturned ?? 0);
    if (method !== PM.cash && changePaise !== 0n) {
      throw new ValidationError("changeReturned is only valid for cash lines.");
    }

    let netPaise: bigint;
    if (method === PM.cash) {
      netPaise = tenderPaise - changePaise;
      if (netPaise <= 0n) {
        throw new ValidationError("Cash line must have net amount (amount minus change) greater than zero.");
      }
    } else {
      netPaise = tenderPaise;
    }
    sumNet += netPaise;
    validated.push({
      method,
      tenderPaise,
      changePaise,
      netPaise,
      gatewayReference: line.gatewayReference?.trim() || null,
      customModeName: method === PM.custom ? line.customModeName!.trim() : null,
    });
  }

  if (sumNet !== remainingPaise) {
    throw new ValidationError(
      `Split payments must equal the remaining balance exactly (expected ${fromPaise(remainingPaise).toFixed(2)}, got ${fromPaise(sumNet).toFixed(2)}).`,
    );
  }

  const now = new Date();
  const createdIds: string[] = [];

  const updatedOrder = await app.prisma.$transaction(async (tx) => {
    for (const v of validated) {
      const p = await tx.payment.create({
        data: {
          orderId: body.orderId,
          method: v.method,
          status: PS.completed,
          amount: new Prisma.Decimal(fromPaise(v.tenderPaise).toFixed(2)),
          changeReturned: new Prisma.Decimal(fromPaise(v.changePaise).toFixed(2)),
          referenceId: v.gatewayReference,
          customModeName: v.customModeName,
          paidAt: now,
          recordedAt: now,
          recordedById: staffId,
          isTip: false,
        },
      });
      createdIds.push(p.id);
    }

    await tx.order.update({
      where: { id: body.orderId },
      data: { status: "completed" },
    });

    if (order.orderType === "dine_in" && order.tableId) {
      await setTableAvailableInTransaction(tx, outletId, order.tableId);
    }

    return tx.order.findFirst({ where: { id: body.orderId } });
  });

  for (const id of createdIds) {
    const p = await app.prisma.payment.findUnique({ where: { id }, include: { refunds: true } });
    if (p) emitPaymentCompleted(outletId, { orderId: body.orderId, payment: serializePayment(p) });
  }

  emitOrderStatusUpdated(outletId, {
    orderId: body.orderId,
    status: "completed",
    grandTotal: Number(order.grandTotal),
  });
  await autoBumpOrderFromPos(app, outletId, body.orderId);


  if (order.orderType === "dine_in" && order.tableId) {
    await invalidateTablesCache(app, outletId);
    await emitSerializedTable(app, outletId, order.tableId);
  }

  await invalidateInvoiceCache(app, body.orderId);


  try {
    await applyBOMDeductions(app, outletId, user.merchant_id, body.orderId, staffId);
    // Added Sprint 20 loyalty hook
    await awardLoyaltyPoints(app, { orderId: body.orderId, merchantId: user.merchant_id, actorId: staffId });
  } catch (e) {
    app.log.warn({ err: e, orderId: body.orderId }, "applyBOMDeductions after split payment failed");
  }

  void notifyOwnerDashboardOrderComplete(app, user.merchant_id, outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "payments",
    action: "split_payment_recorded",
    entityId: body.orderId,
    metadata: {
      lines: validated.map((v, i) => ({
        paymentMode: v.method,
        amount: fromPaise(v.tenderPaise),
        changeReturned: fromPaise(v.changePaise),
        gatewayReference: body.payments[i]?.gatewayReference ?? null,
      })),
    },
  });

  const payments = await app.prisma.payment.findMany({
    where: { id: { in: createdIds } },
    include: { refunds: { where: { isActive: true } } },
    orderBy: { createdAt: "asc" },
  });

  return {
    payments: payments.map((p) => serializePayment(p)),
    order: updatedOrder,
  };
}

export async function recordTipPayment(
  app: FastifyInstance,
  user: JwtUser,
  body: { orderId: string; amount: number; attributedTo?: string | null },
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  if (body.amount <= 0) throw new ValidationError("Tip amount must be greater than zero.");

  const order = await app.prisma.order.findFirst({
    where: { id: body.orderId, outletId, isActive: true },
    include: { outlet: true },
  });
  if (!order) throw new NotFoundError("Order not found");
  if (order.status !== "completed") {
    throw new ValidationError("Tips can only be recorded on completed orders.");
  }

  const prefs = await getOutletPreferences(app, outletId);
  if (prefs && prefs.tipEnabled === false) {
    throw new ValidationError("Tips are disabled for this outlet.");
  }
  const tipAttr = prefs?.tipAttribution ?? "pooled";
  if (tipAttr === "staff_attributed" && !body.attributedTo?.trim()) {
    throw new ValidationError("attributedTo is required when outlet tip attribution is staff_attributed.");
  }

  let tipToId: string | null = null;
  if (body.attributedTo?.trim()) {
    const st = await app.prisma.staff.findFirst({
      where: { id: body.attributedTo.trim(), outletId, isActive: true },
    });
    if (!st) throw new NotFoundError("Attributed staff not found.");
    tipToId = st.id;
  }

  const tipDec = new Prisma.Decimal(body.amount.toFixed(2));
  const now = new Date();

  const payment = await app.prisma.$transaction(async (tx) => {
    const p = await tx.payment.create({
      data: {
        orderId: body.orderId,
        method: PM.cash,
        status: PS.completed,
        amount: tipDec,
        changeReturned: new Prisma.Decimal(0),
        paidAt: now,
        recordedAt: now,
        recordedById: staffId,
        isTip: true,
        tipAttributedToId: tipToId,
      },
    });
    await tx.order.update({
      where: { id: body.orderId },
      data: { tipAmount: { increment: tipDec } },
    });
    return p;
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "payments",
    action: "tip_recorded",
    entityId: payment.id,
    metadata: { orderId: body.orderId, amount: body.amount, attributedTo: tipToId },
  });

  emitPaymentCompleted(outletId, {
    orderId: body.orderId,
    payment: serializePayment({ ...payment, refunds: [] }),
    isTip: true,
  });

  await invalidateInvoiceCache(app, body.orderId);


  void notifyOwnerDashboardPayment(app, user.merchant_id, outletId);

  const full = await app.prisma.payment.findUnique({
    where: { id: payment.id },
    include: { refunds: { where: { isActive: true } } },
  });

  return { payment: serializePayment(full!) };
}

export async function refundPayment(
  app: FastifyInstance,
  user: JwtUser,
  paymentId: string,
  body: { refundAmount: number; refundMode: string; reason: string; authorizedBy: string },
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  if (!body.reason?.trim()) throw new ValidationError("reason is required.");
  if (!body.authorizedBy?.trim()) throw new ValidationError("authorizedBy is required.");
  await assertAuthorisingManager(app, outletId, body.authorizedBy.trim());

  if (body.refundAmount <= 0) throw new ValidationError("refundAmount must be greater than zero.");

  const modeMap: Record<string, RefundMode> = {
    cash: RefundMode.cash,
    original_mode: RefundMode.original_mode,
    store_credit: RefundMode.store_credit,
  };
  const refundMode = modeMap[body.refundMode];
  if (!refundMode) throw new ValidationError(`Invalid refundMode: ${body.refundMode}`);

  const payment = await app.prisma.payment.findFirst({
    where: { id: paymentId, isActive: true, order: { outletId, isActive: true } },
    include: {
      order: true,
      refunds: { where: { isActive: true } },
    },
  });
  if (!payment) throw new NotFoundError("Payment not found");
  if (payment.status !== PS.paid && payment.status !== PS.completed) {
    throw new ValidationError("Only completed payments can be refunded.");
  }

  const alreadyRefundedPaise = payment.refunds.reduce((s, r) => s + toPaise(r.amount), 0n);
  const maxRefundablePaise = toPaise(payment.amount) - alreadyRefundedPaise;
  const requestPaise = toPaise(body.refundAmount);
  if (requestPaise > maxRefundablePaise) {
    throw new ValidationError("refundAmount exceeds the refundable balance on this payment.");
  }

  const isFullRefund = requestPaise === maxRefundablePaise;

  const orderBefore = payment.order;

  await app.prisma.$transaction(async (tx) => {
    await tx.refund.create({
      data: {
        paymentId: payment.id,
        amount: new Prisma.Decimal(body.refundAmount.toFixed(2)),
        refundMode,
        reason: body.reason.trim(),
        authorizedById: body.authorizedBy.trim(),
      },
    });

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: isFullRefund ? PS.refunded : payment.status },
    });

    if (orderBefore.status === "completed") {
      await tx.order.update({
        where: { id: orderBefore.id },
        data: { status: "billed" },
      });
    }
  });

  if (refundMode === RefundMode.store_credit && orderBefore.customerId) {
    const outletPrefs = await getOutletPreferences(app, outletId);
    const redeemRate = Number(outletPrefs?.loyaltyRedeemRate ?? 0);
    if (!(redeemRate > 0)) {
      throw new ValidationError("loyaltyRedeemRate must be configured for store-credit refunds.");
    }
    const points = Math.floor(body.refundAmount / redeemRate);
    if (points > 0) {
      // Completed Sprint 20
      await adjustLoyaltyPoints(app, {
        customerId: orderBefore.customerId,
        merchantId: user.merchant_id,
        actorId: staffId,
        points,
        reason: `Store credit issued for refund #${orderBefore.gstInvoiceNumber ?? orderBefore.orderNo}`,
        orderId: orderBefore.id,
      });
    }
  }

  const orderAfter = await app.prisma.order.findFirst({ where: { id: orderBefore.id } });

  emitOrderStatusUpdated(outletId, {
    orderId: orderBefore.id,
    status: orderAfter?.status ?? orderBefore.status,
    grandTotal: Number(orderAfter?.grandTotal ?? orderBefore.grandTotal),
  });

  await invalidateKitchenQueueCache(app, outletId);

  void notifyOwnerDashboardOrderComplete(app, user.merchant_id, outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "payments",
    action: "payment_refunded",
    entityId: payment.id,
    metadata: {
      refundAmount: body.refundAmount,
      refundMode,
      reason: body.reason.trim(),
      authorizedBy: body.authorizedBy.trim(),
      originalPaymentAmount: Number(payment.amount),
    },
  });

  await invalidateInvoiceCache(app, orderBefore.id);

  const refundRow = await app.prisma.refund.findFirst({
    where: { paymentId: payment.id, isActive: true },
    orderBy: { createdAt: "desc" },
  });

  return {
    refund: refundRow
      ? {
          id: refundRow.id,
          paymentId: refundRow.paymentId,
          amount: Number(refundRow.amount),
          refundMode: refundRow.refundMode,
          reason: refundRow.reason,
          authorizedById: refundRow.authorizedById,
          createdAt: refundRow.createdAt.toISOString(),
        }
      : null,
    order: orderAfter,
  };
}

export async function getPaymentsForOrder(app: FastifyInstance, user: JwtUser, orderId: string) {
  const outletId = requireOutletId(user);
  const order = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    select: { id: true },
  });
  if (!order) throw new NotFoundError("Order not found");

  const payments = await app.prisma.payment.findMany({
    where: { orderId, isActive: true },
    include: { refunds: { where: { isActive: true }, orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "asc" },
  });

  const { remainingPaise } = await getOrderRemainingBalancePaise(app.prisma, orderId);

  return {
    orderId,
    remainingBalance: fromPaise(remainingPaise > 0n ? remainingPaise : 0n),
    payments: payments.map((p) => serializePayment(p)),
  };
}

export type SettlementQuery = {
  dateFrom: string;
  dateTo: string;
  registerId?: string | null;
};

export async function getPaymentSettlement(app: FastifyInstance, user: JwtUser, q: SettlementQuery) {
  const outletId = requireOutletId(user);
  const from = new Date(q.dateFrom);
  const to = new Date(q.dateTo);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new ValidationError("Invalid dateFrom or dateTo.");
  }

  const payments = await app.prisma.payment.findMany({
    where: {
      isActive: true,
      status: { in: SETTLED },
      recordedAt: { gte: from, lte: to },
      order: {
        outletId,
        ...(q.registerId ? { registerId: q.registerId } : {}),
      },
    },
    select: {
      method: true,
      amount: true,
      changeReturned: true,
      isTip: true,
    },
  });

  const perMode = new Map<string, number>();
  let tips = 0;
  for (const p of payments) {
    if (p.isTip) {
      tips += Number(p.amount);
      continue;
    }
    const net = fromPaise(paymentNetCreditTowardOrderPaise(p));
    const key = p.method;
    perMode.set(key, (perMode.get(key) ?? 0) + net);
  }

  const refunds = await app.prisma.refund.findMany({
    where: {
      isActive: true,
      createdAt: { gte: from, lte: to },
      payment: {
        isActive: true,
        order: {
          outletId,
          ...(q.registerId ? { registerId: q.registerId } : {}),
        },
      },
    },
    select: { amount: true },
  });
  const refundTotal = refunds.reduce((s, r) => s + Number(r.amount), 0);

  const collected = [...perMode.entries()].reduce((s, [, v]) => s + v, 0);
  const netSettled = collected + tips - refundTotal;

  return {
    dateFrom: from.toISOString(),
    dateTo: to.toISOString(),
    registerId: q.registerId ?? null,
    collectedByMode: Object.fromEntries(perMode),
    totalTips: tips,
    totalRefunds: refundTotal,
    netSettled,
  };
}
