import type { FastifyInstance, JwtUser } from "fastify";
import { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service";
import { computeBillBreakdown, deriveInvoiceType } from "./billingService.js";
import { getOutletPreferences } from "./preferences.service";
import { invalidateOrdersActiveCache, syncOrderMoneyFromLines } from "./order-lifecycle.service";
import { assertRegisterShiftOpen, getOrderDetail, resolveStaffId } from "./order.service";
import { invalidateKitchenQueueCache } from "./kitchen-queue-cache.service.js";
import { emitOrderStatusUpdated } from "./order-socket.service";
import { getPermissionMatrix } from "./permission.service";
import { nextInvoiceSequenceValue } from "./invoice-sequence.service";
import { applyPromoRulesInTransaction } from "./promo-apply.service";
import { getActivePromoRulesForEngineCached } from "./promo-rules.service";
import { toPaise } from "../utils/money.js";
import { buildInvoicePayloadJson } from "./invoice-payload.service.js";
import { getCachedInvoiceJson, setCachedInvoiceJson } from "./invoice-cache.service.js";

const FINALISABLE_STATUSES = new Set(["sent_to_kitchen", "preparing", "ready", "served"]);

function invoiceDateTag(timezone: string): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const d = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}${m}${d}`.replace(/-/g, "");
}

function formatGstInvoiceNumber(prefix: string, dateTag: string, seq: number): string {
  const p = prefix.trim() || "INV";
  return `${p}-${dateTag}-${String(seq).padStart(5, "0")}`;
}

async function assertCanApplyDiscount(app: FastifyInstance, user: JwtUser): Promise<void> {
  const matrix = await getPermissionMatrix(app, user.merchant_id);
  const perms = matrix[user.role] ?? {};
  if (perms["can_apply_discount"] !== true) {
    throw new ForbiddenError("Missing permission: can_apply_discount");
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

export async function getOrderBillPreview(app: FastifyInstance, user: JwtUser, orderId: string) {
  const outletId = requireOutletId(user);
  const order = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: { outlet: true },
  });
  if (!order) throw new NotFoundError("Order not found");

  const bill = await computeBillBreakdown(app, { orderId, outletId });
  const p = await getOutletPreferences(app, outletId);
  return {
    bill,
    discountPolicy: {
      discountRequiresManager: p?.discountRequiresManager ?? false,
      discountManagerThresholdPercent: Number(p?.discountManagerThresholdPercent ?? 10),
    },
  };
}

export async function applyOrderDiscount(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  body: {
    discountType: "percentage" | "flat";
    discountValue: number;
    scope: "order_level" | "item_level";
    orderItemId?: string | null;
    reason?: string | null;
    authorizedBy?: string | null;
  },
) {
  await assertCanApplyDiscount(app, user);
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const order = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: {
      items: { where: { isActive: true } },
      outlet: true,
    },
  });
  if (!order) throw new NotFoundError("Order not found");
  if (order.status === "billed" || order.status === "completed" || order.status === "cancelled") {
    throw new ValidationError("Cannot modify discounts on this order.");
  }

  if (body.scope === "item_level") {
    if (!body.orderItemId) throw new ValidationError("orderItemId is required for item-level discounts.");
    const line = order.items.find((i) => i.id === body.orderItemId);
    if (!line) throw new ValidationError("Order line not found on this order.");
  }

  const prefs = await getOutletPreferences(app, outletId);
  let authorizedById: string | null = null;

  if (body.discountType === "percentage" && prefs?.discountRequiresManager) {
    const threshold = Number(prefs.discountManagerThresholdPercent ?? 10);
    if (body.discountValue > threshold) {
      if (!body.authorizedBy) {
        throw new ValidationError("Manager authorisation (authorizedBy) is required for this discount.");
      }
      await assertAuthorisingManager(app, outletId, body.authorizedBy);
      authorizedById = body.authorizedBy;
    }
  }

  let amount = new Prisma.Decimal(0);
  if (body.discountType === "flat") {
    amount = new Prisma.Decimal(body.discountValue);
  } else if (body.scope === "order_level") {
    const sub = order.items.reduce((s, i) => s.add(i.lineTotal), new Prisma.Decimal(0));
    amount = sub.mul(body.discountValue).div(100);
  } else {
    const line = order.items.find((i) => i.id === body.orderItemId)!;
    amount = line.lineTotal.mul(body.discountValue).div(100);
  }

  if (amount.lessThanOrEqualTo(0)) throw new ValidationError("Computed discount amount must be positive.");

  await app.prisma.orderDiscount.create({
    data: {
      orderId,
      label: body.discountType === "percentage" ? `${body.discountValue}% off` : `Flat ${body.discountValue}`,
      amount,
      scope: body.scope,
      orderItemId: body.scope === "item_level" ? body.orderItemId! : null,
      discountType: body.discountType,
      discountValue: new Prisma.Decimal(body.discountValue),
      reason: body.reason?.trim() || null,
      authorizedById,
    },
  });

  await syncOrderMoneyFromLines(app.prisma, orderId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "orders",
    action: "discount_applied",
    entityId: orderId,
    metadata: {
      discountType: body.discountType,
      discountValue: body.discountValue,
      scope: body.scope,
      orderItemId: body.orderItemId ?? null,
      authorizedById,
    },
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: { items: true },
  });
  if (full) {
    emitOrderStatusUpdated(outletId, {
      orderId,
      status: full.status,
      subtotal: Number(full.subtotal),
      grandTotal: Number(full.grandTotal),
      isOnHold: full.isOnHold,
      holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
    });
  }
  await invalidateOrdersActiveCache(app, outletId);

  return computeBillBreakdown(app, { orderId, outletId });
}

export async function removeOrderDiscount(app: FastifyInstance, user: JwtUser, orderId: string, discountId: string) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const matrix = await getPermissionMatrix(app, user.merchant_id);
  const rolePerms = matrix[user.role] ?? {};
  const canApplyDiscount = rolePerms["can_apply_discount"] === true;
  const canTakeOrders = rolePerms["canTakeOrders"] === true;

  const d = await app.prisma.orderDiscount.findFirst({
    where: { id: discountId, orderId, isActive: true },
    include: { order: { include: { outlet: { select: { timezone: true } } } } },
  });
  if (!d || d.order.outletId !== outletId) throw new NotFoundError("Discount not found");

  const isPromo = d.promoRuleId != null;
  if (isPromo) {
    if (!canApplyDiscount && !canTakeOrders) {
      throw new ForbiddenError("Missing permission to remove this promo.");
    }
  } else if (!canApplyDiscount) {
    throw new ForbiddenError("Missing permission: can_apply_discount");
  }

  if (d.order.status === "billed" || d.order.status === "completed" || d.order.status === "cancelled") {
    throw new ValidationError("Cannot remove discounts on this order.");
  }

  const tz = d.order.outlet.timezone?.trim();
  if (!tz) throw new ForbiddenError("Outlet timezone missing");

  if (d.promoRuleId) {
    const promoRules = await getActivePromoRulesForEngineCached(app, outletId);
    await app.prisma.$transaction(async (tx) => {
      const current = await tx.order.findFirst({
        where: { id: orderId },
        select: { staffPromoPickIds: true },
      });
      const nextPicks = (current?.staffPromoPickIds ?? []).filter((id) => id !== d.promoRuleId);
      await tx.order.update({
        where: { id: orderId },
        data: { staffPromoPickIds: nextPicks },
      });
      await applyPromoRulesInTransaction(tx, {
        orderId,
        orderType: d.order.orderType,
        outletTimezone: tz,
        rules: promoRules,
        staffSelectedPromoRuleIds: nextPicks,
      });
    });
  } else {
    await app.prisma.orderDiscount.update({
      where: { id: discountId },
      data: { isActive: false },
    });
    await syncOrderMoneyFromLines(app.prisma, orderId);
  }

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "orders",
    action: "discount_removed",
    entityId: orderId,
    metadata: { discountId, promoRuleId: d.promoRuleId },
  });

  const full = await app.prisma.order.findFirst({ where: { id: orderId, outletId } });
  if (full) {
    emitOrderStatusUpdated(outletId, {
      orderId,
      status: full.status,
      subtotal: Number(full.subtotal),
      grandTotal: Number(full.grandTotal),
      isOnHold: full.isOnHold,
      holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
    });
  }
  await invalidateOrdersActiveCache(app, outletId);

  return computeBillBreakdown(app, { orderId, outletId });
}

export async function setOrderChargeOverride(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  body: { chargeId: string; isApplied: boolean },
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const order = await app.prisma.order.findFirst({ where: { id: orderId, outletId, isActive: true } });
  if (!order) throw new NotFoundError("Order not found");
  if (order.status === "billed" || order.status === "completed" || order.status === "cancelled") {
    throw new ValidationError("Cannot change charges on this order.");
  }

  const ch = await app.prisma.additionalCharge.findFirst({
    where: { id: body.chargeId, outletId, isActive: true },
  });
  if (!ch) throw new NotFoundError("Additional charge not found");

  await app.prisma.orderCharge.upsert({
    where: { orderId_additionalChargeId: { orderId, additionalChargeId: body.chargeId } },
    create: {
      orderId,
      additionalChargeId: body.chargeId,
      isApplied: body.isApplied,
      isOverridden: true,
      overriddenById: staffId,
    },
    update: {
      isApplied: body.isApplied,
      isOverridden: true,
      overriddenById: staffId,
    },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "orders",
    action: "order_charge_override",
    entityId: orderId,
    metadata: { chargeId: body.chargeId, isApplied: body.isApplied },
  });

  await invalidateOrdersActiveCache(app, outletId);
  return computeBillBreakdown(app, { orderId, outletId });
}

export async function finaliseOrderBill(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  body: { tipAmount?: number },
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const order = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: { outlet: true, customer: { select: { gstin: true } } },
  });
  if (!order) throw new NotFoundError("Order not found");
  if (order.gstInvoiceNumber) throw new ValidationError("Order is already billed.");
  if (!FINALISABLE_STATUSES.has(order.status)) {
    throw new ValidationError("Order cannot be billed in its current status.");
  }

  const tip = body.tipAmount ?? 0;
  if (tip < 0) throw new ValidationError("tipAmount cannot be negative.");
  const tipPaise = toPaise(tip);

  const breakdown = await computeBillBreakdown(app, { orderId, outletId, tipAmountPaise: tipPaise });

  const dateTag = invoiceDateTag(order.outlet.timezone);
  const prefix = order.outlet.billPrefix ?? "INV";

  const { invNo } = await app.prisma.$transaction(async (tx) => {
    const seq = await nextInvoiceSequenceValue(tx, outletId);
    const num = formatGstInvoiceNumber(prefix, dateTag, seq);
    // Updated Sprint 12: persist GST invoice type and additional charge base total for reports.
    const invoiceType = deriveInvoiceType(order.outlet.gstin, order.customer?.gstin);
    await tx.order.update({
      where: { id: orderId },
      data: {
        subtotal: new Prisma.Decimal(breakdown.subtotal),
        discountTotal: new Prisma.Decimal(breakdown.discountAmount),
        taxTotal: new Prisma.Decimal(breakdown.taxAmount + breakdown.additionalChargesTax),
        grandTotal: new Prisma.Decimal(breakdown.totalAmount),
        tipAmount: new Prisma.Decimal(breakdown.tipAmount),
        gstInvoiceNumber: num,
        billedAt: new Date(),
        status: "billed",
        invoiceType,
        additionalChargesAmount: new Prisma.Decimal(breakdown.additionalCharges),
      },
    });
    return { invNo: num };
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "orders",
    action: "order_billed",
    entityId: orderId,
    metadata: { after_value: { ...breakdown, gstInvoiceNumber: invNo } },
  });

  const full = await app.prisma.order.findFirst({ where: { id: orderId, outletId } });
  if (full) {
    emitOrderStatusUpdated(outletId, {
      orderId,
      status: full.status,
      subtotal: Number(full.subtotal),
      grandTotal: Number(full.grandTotal),
      isOnHold: full.isOnHold,
      holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
    });
  }
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);

  try {
    const inv = await buildInvoicePayloadJson(app, outletId, orderId);
    await setCachedInvoiceJson(app, orderId, JSON.stringify(inv));
  } catch (err) {
    app.log.warn({ err, orderId }, "Invoice cache warm after finalise failed");
  }

  const detail = await getOrderDetail(app, user, orderId);
  return { order: detail, bill: breakdown, gstInvoiceNumber: invNo };
}

export async function getInvoicePayload(app: FastifyInstance, user: JwtUser, orderId: string) {
  const outletId = requireOutletId(user);
  const cached = await getCachedInvoiceJson(app, orderId);
  if (cached) {
    try {
      return JSON.parse(cached) as Awaited<ReturnType<typeof buildInvoicePayloadJson>>;
    } catch {
      /* fall through */
    }
  }
  const built = await buildInvoicePayloadJson(app, outletId, orderId);
  await setCachedInvoiceJson(app, orderId, JSON.stringify(built));
  return built;
}
