import { LoyaltyTransactionType, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { ForbiddenError, ValidationError } from "../utils/errors.js";
import { emitLoyaltyTierUpgraded } from "./loyalty-socket.service.js";
import { writeAuditLog } from "./audit.service.js";
import { getMerchantLoyaltyTierConfig } from "./loyalty-tier-config.service.js";
import { getOutletPreferences } from "./preferences.service.js";

async function resolveOrderAndPrefs(app: FastifyInstance, orderId: string) {
  const order = await app.prisma.order.findFirst({
    where: { id: orderId, isActive: true },
    select: {
      id: true,
      outletId: true,
      customerId: true,
      grandTotal: true,
      orderNo: true,
      gstInvoiceNumber: true,
      customer: { select: { fullName: true } },
      outlet: { select: { preferences: true } },
    },
  });
  if (!order) return null;
  const prefs = order.outlet?.preferences;
  if (!prefs || !prefs.loyaltyEnabled) return null;
  return { order, prefs };
}

export async function evaluateTierUpgrade(app: FastifyInstance, customerId: string, outletIdForEvent?: string) {
  const customer = await app.prisma.customer.findFirst({
    where: { id: customerId, isActive: true },
    select: {
      id: true,
      merchantId: true,
      fullName: true,
      loyaltyTier: true,
      totalSpend: true,
      orders: { select: { outletId: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!customer) return null;
  const tiers = await getMerchantLoyaltyTierConfig(app, customer.merchantId);
  const nextTier =
    [...tiers]
      .sort((a, b) => b.tierOrder - a.tierOrder)
      .find((t) => Number(customer.totalSpend) >= t.minSpend)?.tierName ?? customer.loyaltyTier;
  if (nextTier === customer.loyaltyTier) return customer.loyaltyTier;

  await app.prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customer.id },
      data: { loyaltyTier: nextTier },
    });
    await tx.loyaltyTransaction.create({
      data: {
        customerId: customer.id,
        transactionType: LoyaltyTransactionType.adjusted,
        points: 0,
        description: `Tier upgraded to ${nextTier}`,
      },
    });
  });

  const outletId = outletIdForEvent ?? customer.orders[0]?.outletId;
  if (outletId) {
    emitLoyaltyTierUpgraded(outletId, {
      customerId: customer.id,
      customerName: customer.fullName,
      newTier: nextTier,
      message: `Congratulations ${customer.fullName}! You have been upgraded to ${nextTier}.`,
    });
  }

  return nextTier;
}

/** Added Sprint 20 loyalty hook. */
export async function awardLoyaltyPoints(
  app: FastifyInstance,
  input: { orderId: string; merchantId: string; actorId: string | null },
) {
  const ctx = await resolveOrderAndPrefs(app, input.orderId);
  if (!ctx?.order.customerId) return { awarded: 0 };

  const exists = await app.prisma.loyaltyTransaction.findFirst({
    where: {
      customerId: ctx.order.customerId,
      orderId: ctx.order.id,
      transactionType: LoyaltyTransactionType.earned,
      isActive: true,
    },
    select: { id: true },
  });
  if (exists) return { awarded: 0 };

  const earnRate = Number(ctx.prefs.loyaltyEarnRate ?? 0);
  const pointsToAward = Math.max(0, Math.floor(Number(ctx.order.grandTotal) * (Number.isFinite(earnRate) ? earnRate : 0)));

  await app.prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: ctx.order.customerId! },
      data: {
        loyaltyPoints: { increment: pointsToAward },
        totalSpend: { increment: ctx.order.grandTotal },
        totalOrders: { increment: 1 },
        lastSeenAt: new Date(),
      },
    });
    await tx.loyaltyTransaction.create({
      data: {
        customerId: ctx.order.customerId!,
        orderId: ctx.order.id,
        transactionType: LoyaltyTransactionType.earned,
        points: pointsToAward,
        description: `Points earned on order #${ctx.order.gstInvoiceNumber ?? ctx.order.orderNo}`,
      },
    });
  });
  await app.redis.del(`customer:detail:${ctx.order.customerId}`);

  await evaluateTierUpgrade(app, ctx.order.customerId!, ctx.order.outletId);
  await writeAuditLog(app, {
    merchantId: input.merchantId,
    actorId: input.actorId,
    module: "loyalty",
    action: "loyalty_points_awarded",
    entityId: ctx.order.customerId!,
    metadata: { orderId: ctx.order.id, points: pointsToAward },
  });
  return { awarded: pointsToAward };
}

export async function adjustLoyaltyPoints(
  app: FastifyInstance,
  input: { customerId: string; merchantId: string; actorId: string | null; points: number; reason: string; orderId?: string },
) {
  const customerRow = await app.prisma.customer.findFirst({
    where: { id: input.customerId, merchantId: input.merchantId, isActive: true },
    select: { id: true, orders: { where: { isActive: true }, orderBy: { createdAt: "desc" }, take: 1, select: { outletId: true } } },
  });
  if (!customerRow) throw new ValidationError("Customer not found.");
  const effectiveOutletId = customerRow.orders[0]?.outletId;
  if (effectiveOutletId) {
    const prefs = await getOutletPreferences(app, effectiveOutletId);
    if (!prefs?.loyaltyEnabled) {
      throw new ForbiddenError("Loyalty programme is not enabled for this outlet.");
    }
  }

  const p = Math.trunc(input.points);
  if (!p) throw new ValidationError("points must be a non-zero integer.");
  if (!input.reason.trim()) throw new ValidationError("reason is required.");

  const customer = await app.prisma.customer.findFirst({
    where: { id: input.customerId, merchantId: input.merchantId, isActive: true },
    select: { id: true, loyaltyPoints: true },
  });
  if (!customer) throw new ValidationError("Customer not found.");
  if (customer.loyaltyPoints + p < 0) {
    throw new ValidationError("Loyalty deduction exceeds current balance.");
  }

  await app.prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customer.id },
      data: { loyaltyPoints: { increment: p } },
    });
    await tx.loyaltyTransaction.create({
      data: {
        customerId: customer.id,
        orderId: input.orderId ?? null,
        transactionType: LoyaltyTransactionType.adjusted,
        points: p,
        description: input.reason.trim(),
      },
    });
  });
  await app.redis.del(`customer:detail:${customer.id}`);

  await evaluateTierUpgrade(app, customer.id);
  await writeAuditLog(app, {
    merchantId: input.merchantId,
    actorId: input.actorId,
    module: "loyalty",
    action: "loyalty_points_adjusted",
    entityId: customer.id,
    metadata: { points: p, reason: input.reason.trim() },
  });
}

export async function redeemLoyaltyPoints(
  app: FastifyInstance,
  input: {
    customerId: string;
    merchantId: string;
    actorId: string | null;
    orderId: string;
    pointsToRedeem: number;
    outletId: string;
  },
) {
  const points = Math.floor(input.pointsToRedeem);
  if (!(points > 0)) throw new ValidationError("pointsToRedeem must be greater than 0.");

  const order = await app.prisma.order.findFirst({
    where: { id: input.orderId, outletId: input.outletId, isActive: true },
    include: { outlet: { include: { preferences: true } } },
  });
  if (!order) throw new ValidationError("Order not found.");
  if (order.status !== "billed") throw new ValidationError("Order must be billed before loyalty redemption.");
  const prefs = order.outlet.preferences;
  if (!prefs?.loyaltyEnabled) throw new ForbiddenError("Loyalty programme is not enabled for this outlet.");
  const minRedeem = Number(prefs.loyaltyMinRedeem ?? 0);
  if (points < minRedeem) throw new ValidationError(`Minimum redeem points is ${minRedeem}.`);

  const redeemRate = Number(prefs.loyaltyRedeemRate ?? 0);
  if (!(redeemRate > 0)) throw new ValidationError("Invalid loyaltyRedeemRate for outlet.");
  const rupeeValue = Number((points * redeemRate).toFixed(2));
  if (rupeeValue > Number(order.grandTotal)) {
    throw new ValidationError("Loyalty redemption value exceeds order total.");
  }

  const customer = await app.prisma.customer.findFirst({
    where: { id: input.customerId, merchantId: input.merchantId, isActive: true },
    select: { id: true, loyaltyPoints: true },
  });
  if (!customer) throw new ValidationError("Customer not found.");
  if (points > customer.loyaltyPoints) throw new ValidationError("Insufficient loyalty points.");

  const out = await app.prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customer.id },
      data: { loyaltyPoints: { decrement: points } },
    });
    await tx.loyaltyTransaction.create({
      data: {
        customerId: customer.id,
        orderId: order.id,
        transactionType: LoyaltyTransactionType.redeemed,
        points: -points,
        description: `Points redeemed on order #${order.gstInvoiceNumber ?? order.orderNo}`,
      },
    });
    const payment = await tx.payment.create({
      data: {
        orderId: order.id,
        method: PaymentMethod.wallet,
        status: PaymentStatus.completed,
        amount: new Prisma.Decimal(rupeeValue.toFixed(2)),
        changeReturned: new Prisma.Decimal(0),
        recordedAt: new Date(),
        paidAt: new Date(),
        recordedById: input.actorId,
      },
    });
    const fresh = await tx.customer.findUniqueOrThrow({
      where: { id: customer.id },
      select: { loyaltyPoints: true },
    });
    return { payment, loyaltyPoints: fresh.loyaltyPoints };
  });
  await app.redis.del(`customer:detail:${customer.id}`);

  await writeAuditLog(app, {
    merchantId: input.merchantId,
    actorId: input.actorId,
    module: "loyalty",
    action: "loyalty_points_redeemed",
    entityId: customer.id,
    metadata: { orderId: order.id, pointsRedeemed: points, amount: rupeeValue },
  });

  return out;
}
