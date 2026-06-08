import { Prisma, type OrderStatus, type OrderType } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import type { OrderLifecycleSnapshot } from "../types/order-lifecycle.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { getPermissionMatrix } from "./permission.service";
import { ensureOwnerStaffForOutlet } from "./owner-staff.service";
import { writeAuditLog } from "./audit.service";
import {
  invalidateTablesCache,
  emitSerializedTable,
  setTableAvailableInTransaction,
} from "./table.service";
import {
  emitOrderCreatedKotPayload,
  emitOrderStatusUpdated,
  emitKotFiredPayload,
  emitKdsOrderBumped,
} from "./order-socket.service";
import { invalidateKitchenQueueCache } from "./kitchen-queue-cache.service";
import { buildKotPayloadsForOrderDetail } from "./kot-payload.service";
import { money, orderDetailInclude, serializeOrderDetail, type OrderDetailRow } from "./order-payload.js";
import { notifyOwnerDashboardOrderCreate } from "./owner-dashboard-hooks.service.js";

type OrderItemDetailRow = OrderDetailRow["items"][number];

const DEFAULT_KITCHEN_STATION = "Main Kitchen";

const TERMINAL_LIFECYCLE: OrderStatus[] = ["billed", "completed", "cancelled"];

const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "accepted",
  "created",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
];

function dec(n: number | Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(typeof n === "number" ? n.toFixed(2) : n.toString());
}

export const ORDERS_ACTIVE_CACHE_TTL_SECONDS = 30;

export function ordersActiveCacheKey(outletId: string) {
  return `orders:active:${outletId}`;
}

export async function invalidateOrdersActiveCache(app: FastifyInstance, outletId: string) {
  try {
    await app.redis.del(ordersActiveCacheKey(outletId));
  } catch {
    /* redis optional */
  }
}

async function resolveStaffId(app: FastifyInstance, user: JwtUser): Promise<string> {
  if (user.staff_id) return user.staff_id;
  if (user.role === "owner" && user.outlet_id) {
    const row = await ensureOwnerStaffForOutlet(app.prisma, user.merchant_id, user.outlet_id);
    return row.id;
  }
  throw new ForbiddenError("Staff context is required.");
}

function toLifecycleSnapshot(o: OrderDetailRow): OrderLifecycleSnapshot {
  return {
    orderId: o.id,
    orderNo: o.orderNo,
    status: o.status,
    serviceMode: o.orderType,
    isOnHold: o.isOnHold,
    holdStartedAt: o.holdStartedAt?.toISOString() ?? null,
    subtotal: money(o.subtotal),
    discountTotal: money(o.discountTotal),
    taxTotal: money(o.taxTotal),
    grandTotal: money(o.grandTotal),
    tableId: o.tableId,
    items: o.items.map((it: OrderItemDetailRow) => ({
      id: it.id,
      menuItemId: it.menuItemId,
      menuItemName: it.menuItem.name,
      quantity: it.quantity,
      unitPrice: money(it.unitPrice),
      lineTotal: money(it.lineTotal),
      kdsStatus: it.kdsStatus,
      course: it.course,
    })),
  };
}

async function loadOrderDetailRow(
  db: Prisma.TransactionClient | FastifyInstance["prisma"],
  outletId: string,
  orderId: string,
): Promise<OrderDetailRow | null> {
  return db.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: orderDetailInclude,
  });
}

export async function syncOrderMoneyFromLines(db: Prisma.TransactionClient, orderId: string) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { taxTotal: true },
  });
  if (!order) return;
  const items = await db.orderItem.findMany({
    where: { orderId, isActive: true },
    select: { lineTotal: true },
  });
  const subtotal = items.reduce((s, i) => s.add(i.lineTotal), new Prisma.Decimal(0));
  const discAgg = await db.orderDiscount.aggregate({
    where: { orderId, isActive: true },
    _sum: { amount: true },
  });
  const discountTotal = discAgg._sum.amount ?? new Prisma.Decimal(0);
  const grandTotal = subtotal.sub(discountTotal).add(order.taxTotal);
  await db.order.update({
    where: { id: orderId },
    data: { subtotal, discountTotal, grandTotal },
  });
}

async function ensureKitchenTicketsForStationsTx(
  tx: Prisma.TransactionClient,
  outletId: string,
  orderId: string,
  stations: string[],
  status: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const station of stations) {
    const existing = await tx.kitchenTicket.findFirst({
      where: { orderId, outletId, station, isActive: true },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (existing) {
      map.set(station, existing.id);
      continue;
    }
    const kt = await tx.kitchenTicket.create({
      data: { outletId, orderId, station, status },
      select: { id: true },
    });
    map.set(station, kt.id);
  }
  return map;
}

function stationForItem(it: { kitchenTicket: { station: string | null } | null }): string {
  return it.kitchenTicket?.station?.trim() || DEFAULT_KITCHEN_STATION;
}

function emitOrderSocketHoldState(outletId: string, full: OrderDetailRow) {
  emitOrderStatusUpdated(outletId, {
    orderId: full.id,
    status: full.status,
    subtotal: money(full.subtotal),
    grandTotal: money(full.grandTotal),
    isOnHold: full.isOnHold,
    holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
  });
}

export async function holdOrder(app: FastifyInstance, user: JwtUser, orderId: string, reason?: string | null) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const before = await loadOrderDetailRow(app.prisma, outletId, orderId);
  if (!before) throw new NotFoundError("Order not found");
  if (TERMINAL_LIFECYCLE.includes(before.status)) {
    throw new ValidationError("Cannot hold a billed, completed, or cancelled order.");
  }
  if (before.isOnHold) throw new ValidationError("Order is already on hold.");

  const now = new Date();
  await app.prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: { isOnHold: true, holdStartedAt: now },
    });
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "orders",
      action: "order_hold",
      entityId: orderId,
      metadata: {
        before_value: toLifecycleSnapshot(before),
        reason: reason?.trim() || null,
      },
    });
  });

  await invalidateOrdersActiveCache(app, outletId);
  const full = (await loadOrderDetailRow(app.prisma, outletId, orderId))!;
  emitOrderSocketHoldState(outletId, full);
  return serializeOrderDetail(full);
}

export async function unholdOrder(app: FastifyInstance, user: JwtUser, orderId: string) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const before = await loadOrderDetailRow(app.prisma, outletId, orderId);
  if (!before) throw new NotFoundError("Order not found");
  if (!before.isOnHold) throw new ValidationError("Order is not on hold.");

  await app.prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: { isOnHold: false, holdStartedAt: null },
    });
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "orders",
      action: "order_unhold",
      entityId: orderId,
      metadata: { before_value: toLifecycleSnapshot(before) },
    });
  });

  await invalidateOrdersActiveCache(app, outletId);
  const full = (await loadOrderDetailRow(app.prisma, outletId, orderId))!;
  emitOrderSocketHoldState(outletId, full);
  return serializeOrderDetail(full);
}

async function assertCanCancelOrder(
  app: FastifyInstance,
  user: JwtUser,
  order: OrderDetailRow,
  authorizedBy: string | undefined,
) {
  const preKitchen = order.status === "created";
  if (preKitchen) {
    const matrix = await getPermissionMatrix(app, user.merchant_id);
    const rolePerms = matrix[user.role] ?? {};
    if (rolePerms.can_void_order !== true) {
      throw new ForbiddenError("Missing permission: can_void_order (required to cancel an order before kitchen).");
    }
    return;
  }
  if (!authorizedBy?.trim()) {
    throw new ValidationError(
      "This order was sent to the kitchen. Provide authorizedBy (manager or owner staff ID) to cancel.",
    );
  }
  const authorizer = await app.prisma.staff.findFirst({
    where: {
      id: authorizedBy,
      merchantId: user.merchant_id,
      outletId: user.outlet_id,
      isActive: true,
      role: { in: ["manager", "owner"] },
    },
    select: { id: true, fullName: true, role: true },
  });
  if (!authorizer) {
    throw new ValidationError("authorizedBy must be an active manager or owner for this outlet.");
  }
}

export async function cancelOrder(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  body: { reason: string; authorizedBy?: string | null },
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const reason = body.reason.trim();
  if (!reason) throw new ValidationError("reason is required.");

  const before = await loadOrderDetailRow(app.prisma, outletId, orderId);
  if (!before) throw new NotFoundError("Order not found");
  if (TERMINAL_LIFECYCLE.includes(before.status)) {
    throw new ValidationError("Order is already in a terminal state.");
  }

  await assertCanCancelOrder(app, user, before, body.authorizedBy ?? undefined);

  let releasedTableId: string | null = null;

  await app.prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: "cancelled",
        cancelledReason: reason,
        cancelledById: staffId,
        isOnHold: false,
        holdStartedAt: null,
      },
    });

    await tx.orderItem.updateMany({
      where: { orderId, isActive: true, kdsStatus: { not: "cancelled" } },
      data: { kdsStatus: "cancelled" },
    });

    const bumpNow = new Date();
    const ticketsToBump = await tx.kitchenTicket.findMany({
      where: { orderId, outletId, isActive: true, status: { not: "bumped" } },
      select: { id: true },
    });
    if (ticketsToBump.length) {
      await tx.kitchenTicket.updateMany({
        where: { id: { in: ticketsToBump.map((t) => t.id) } },
        data: { status: "bumped", bumpedAt: bumpNow },
      });
    }

    // TODO: Sprint 10 reverse inventory deduction

    if (before.orderType === "dine_in" && before.tableId) {
      const table = await tx.diningTable.findFirst({
        where: { id: before.tableId, outletId, isActive: true },
        select: { currentOrderId: true },
      });
      if (table?.currentOrderId === orderId) {
        await setTableAvailableInTransaction(tx, outletId, before.tableId);
        releasedTableId = before.tableId;
      }
    }

    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "orders",
      action: "order_cancelled",
      entityId: orderId,
      metadata: {
        before_value: toLifecycleSnapshot(before),
        reason,
        authorizedBy: body.authorizedBy ?? null,
      },
    });
  });

  await invalidateOrdersActiveCache(app, outletId);
  await invalidateTablesCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);

  const full = (await loadOrderDetailRow(app.prisma, outletId, orderId))!;
  emitOrderStatusUpdated(outletId, {
    orderId,
    status: full.status,
    subtotal: money(full.subtotal),
    grandTotal: money(full.grandTotal),
    isOnHold: full.isOnHold,
    holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
  });
  const bumpedTickets = await app.prisma.kitchenTicket.findMany({
    where: { orderId, outletId, isActive: true, status: "bumped" },
    select: { id: true, bumpedAt: true },
    orderBy: { createdAt: "asc" },
  });
  const bumpTs = bumpedTickets[0]?.bumpedAt ?? new Date();
  for (const t of bumpedTickets) {
    emitKdsOrderBumped(outletId, {
      kitchenOrderId: t.id,
      orderId,
      bumpedAt: (t.bumpedAt ?? bumpTs).toISOString(),
    });
  }
  if (releasedTableId) {
    await emitSerializedTable(app, outletId, releasedTableId);
  }

  return serializeOrderDetail(full);
}

export async function mergeOrders(
  app: FastifyInstance,
  user: JwtUser,
  sourceOrderId: string,
  targetOrderId: string,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  if (sourceOrderId === targetOrderId) throw new ValidationError("sourceOrderId and targetOrderId must differ.");

  const source = await loadOrderDetailRow(app.prisma, outletId, sourceOrderId);
  const target = await loadOrderDetailRow(app.prisma, outletId, targetOrderId);
  if (!source || !target) throw new NotFoundError("Order not found");
  if (TERMINAL_LIFECYCLE.includes(source.status) || TERMINAL_LIFECYCLE.includes(target.status)) {
    throw new ValidationError("Cannot merge billed, completed, or cancelled orders.");
  }
  if (source.orderType !== target.orderType) {
    throw new ValidationError("Orders must have the same service mode to merge.");
  }

  const itemCount = source.items.length;
  let releasedTableId: string | null = null;

  await app.prisma.$transaction(async (tx) => {
    const stations: string[] = [...new Set(source.items.map((it: OrderItemDetailRow) => stationForItem(it)))];
    const targetTicketStatus =
      target.kitchenTickets[0]?.status === "received" ? "received" : "preparing";
    const ticketMap = await ensureKitchenTicketsForStationsTx(
      tx,
      outletId,
      targetOrderId,
      stations,
      targetTicketStatus,
    );

    for (const it of source.items) {
      const st = stationForItem(it);
      const tid = ticketMap.get(st);
      if (!tid) throw new ValidationError("Could not resolve kitchen ticket for merge.");
      await tx.orderItem.update({
        where: { id: it.id },
        data: { orderId: targetOrderId, kitchenTicketId: tid },
      });
    }

    await tx.orderDiscount.updateMany({
      where: { orderId: sourceOrderId, isActive: true },
      data: { orderId: targetOrderId },
    });

    await syncOrderMoneyFromLines(tx, targetOrderId);

    await tx.order.update({
      where: { id: sourceOrderId },
      data: {
        status: "cancelled",
        cancelledReason: `merged_into_order:${targetOrderId}`,
        cancelledById: staffId,
        isOnHold: false,
        holdStartedAt: null,
      },
    });

    await syncOrderMoneyFromLines(tx, sourceOrderId);

    const mergeBump = new Date();
    const mergeTickets = await tx.kitchenTicket.findMany({
      where: { orderId: sourceOrderId, outletId, isActive: true },
      select: { id: true },
    });
    if (mergeTickets.length) {
      await tx.kitchenTicket.updateMany({
        where: { id: { in: mergeTickets.map((t) => t.id) } },
        data: { status: "bumped", bumpedAt: mergeBump },
      });
    }

    if (source.orderType === "dine_in" && source.tableId) {
      const table = await tx.diningTable.findFirst({
        where: { id: source.tableId, outletId, isActive: true },
        select: { currentOrderId: true },
      });
      if (table?.currentOrderId === sourceOrderId) {
        await setTableAvailableInTransaction(tx, outletId, source.tableId);
        releasedTableId = source.tableId;
      }
    }

    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "orders",
      action: "orders_merged",
      entityId: targetOrderId,
      metadata: {
        before_value: toLifecycleSnapshot(source),
        sourceOrderId,
        targetOrderId,
        itemsMoved: itemCount,
      },
    });
  });

  await invalidateOrdersActiveCache(app, outletId);
  await invalidateTablesCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);

  const targetFull = (await loadOrderDetailRow(app.prisma, outletId, targetOrderId))!;
  const sourceFull = (await loadOrderDetailRow(app.prisma, outletId, sourceOrderId))!;

  emitOrderStatusUpdated(outletId, {
    orderId: targetOrderId,
    status: targetFull.status,
    subtotal: money(targetFull.subtotal),
    grandTotal: money(targetFull.grandTotal),
    isOnHold: targetFull.isOnHold,
    holdStartedAt: targetFull.holdStartedAt?.toISOString() ?? null,
  });
  emitOrderStatusUpdated(outletId, {
    orderId: sourceOrderId,
    status: sourceFull.status,
    subtotal: money(sourceFull.subtotal),
    grandTotal: money(sourceFull.grandTotal),
    isOnHold: sourceFull.isOnHold,
    holdStartedAt: sourceFull.holdStartedAt?.toISOString() ?? null,
  });
  const srcTickets = await app.prisma.kitchenTicket.findMany({
    where: { orderId: sourceOrderId, outletId, isActive: true, status: "bumped" },
    select: { id: true, bumpedAt: true },
  });
  const mb = srcTickets[0]?.bumpedAt ?? new Date();
  for (const t of srcTickets) {
    emitKdsOrderBumped(outletId, {
      kitchenOrderId: t.id,
      orderId: sourceOrderId,
      bumpedAt: (t.bumpedAt ?? mb).toISOString(),
    });
  }
  if (releasedTableId) {
    await emitSerializedTable(app, outletId, releasedTableId);
  }

  return { target: serializeOrderDetail(targetFull), source: serializeOrderDetail(sourceFull) };
}

export async function splitOrder(
  app: FastifyInstance,
  user: JwtUser,
  sourceOrderId: string,
  splitItems: Array<{ orderItemId: string; quantity: number }>,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  if (!splitItems.length) throw new ValidationError("splitItems must not be empty.");

  const sourceBefore = await loadOrderDetailRow(app.prisma, outletId, sourceOrderId);
  if (!sourceBefore) throw new NotFoundError("Order not found");
  if (TERMINAL_LIFECYCLE.includes(sourceBefore.status)) {
    throw new ValidationError("Cannot split a billed, completed, or cancelled order.");
  }

  for (const row of splitItems) {
    if (row.quantity < 1) throw new ValidationError("Each split quantity must be at least 1.");
  }

  let newOrderId = "";

  await app.prisma.$transaction(async (tx) => {
    const sourceRow = await tx.order.findFirst({
      where: { id: sourceOrderId, outletId, isActive: true },
    });
    if (!sourceRow) throw new NotFoundError("Order not found");

    const agg = await tx.order.aggregate({
      where: { outletId },
      _max: { orderNo: true },
    });
    const orderNo = (agg._max.orderNo ?? 0) + 1;

    const newOrder = await tx.order.create({
      data: {
        outletId,
        tableId: null,
        staffId: sourceRow.staffId,
        customerId: sourceRow.customerId,
        registerId: sourceRow.registerId,
        shiftId: sourceRow.shiftId,
        orderType: sourceRow.orderType,
        status: "created",
        orderNo,
        notes: sourceRow.notes,
        subtotal: new Prisma.Decimal(0),
        discountTotal: new Prisma.Decimal(0),
        taxTotal: new Prisma.Decimal(0),
        grandTotal: new Prisma.Decimal(0),
      },
    });
    newOrderId = newOrder.id;

    const newOrderItemStations: Array<{ itemId: string; station: string }> = [];
    let anyNonPendingKds = false;

    for (const spec of splitItems) {
      const item = await tx.orderItem.findFirst({
        where: { id: spec.orderItemId, orderId: sourceOrderId, isActive: true },
        include: {
          kitchenTicket: { select: { station: true } },
          addons: { where: { isActive: true } },
        },
      });
      if (!item) throw new NotFoundError(`Order line not found: ${spec.orderItemId}`);
      if (spec.quantity > item.quantity) {
        throw new ValidationError(`Split quantity exceeds line quantity for item ${spec.orderItemId}.`);
      }

      const station = item.kitchenTicket?.station?.trim() || DEFAULT_KITCHEN_STATION;
      if (item.kdsStatus !== "pending") anyNonPendingKds = true;

      if (spec.quantity === item.quantity) {
        await tx.orderItem.update({
          where: { id: item.id },
          data: { orderId: newOrderId, kitchenTicketId: null },
        });
        newOrderItemStations.push({ itemId: item.id, station });
      } else {
        const ratio = new Prisma.Decimal(spec.quantity).div(item.quantity);
        const newLineTotal = dec(item.unitPrice).mul(spec.quantity);
        const newDisc = dec(item.discountAmount).mul(ratio);
        const newTax = dec(item.taxAmount).mul(ratio);
        const remQty = item.quantity - spec.quantity;
        const remLineTotal = dec(item.unitPrice).mul(remQty);
        const remDisc = dec(item.discountAmount).sub(newDisc);
        const remTax = dec(item.taxAmount).sub(newTax);

        const created = await tx.orderItem.create({
          data: {
            orderId: newOrderId,
            menuItemId: item.menuItemId,
            menuVariantId: item.menuVariantId,
            kitchenTicketId: null,
            quantity: spec.quantity,
            unitPrice: item.unitPrice,
            discountAmount: newDisc,
            taxAmount: newTax,
            lineTotal: newLineTotal,
            notes: item.notes,
            course: item.course,
            kdsStatus: item.kdsStatus,
          },
        });

        for (const ad of item.addons) {
          await tx.orderItemAddon.create({
            data: {
              orderItemId: created.id,
              addonOptionId: ad.addonOptionId,
              unitPrice: ad.unitPrice,
            },
          });
        }

        await tx.orderItem.update({
          where: { id: item.id },
          data: {
            quantity: remQty,
            discountAmount: remDisc,
            taxAmount: remTax,
            lineTotal: remLineTotal,
          },
        });

        newOrderItemStations.push({ itemId: created.id, station });
      }
    }

    const stationsUnique = [...new Set(newOrderItemStations.map((x) => x.station))];
    const ticketStatus =
      anyNonPendingKds || sourceRow.status === "sent_to_kitchen" ? "preparing" : "received";
    const ticketMap = await ensureKitchenTicketsForStationsTx(
      tx,
      outletId,
      newOrderId,
      stationsUnique,
      ticketStatus,
    );

    for (const row of newOrderItemStations) {
      const tid = ticketMap.get(row.station);
      if (!tid) throw new ValidationError("Could not assign kitchen ticket after split.");
      await tx.orderItem.update({
        where: { id: row.itemId },
        data: { kitchenTicketId: tid },
      });
    }

    await syncOrderMoneyFromLines(tx, sourceOrderId);
    await syncOrderMoneyFromLines(tx, newOrderId);

    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "orders",
      action: "order_split",
      entityId: sourceOrderId,
      metadata: {
        before_value: toLifecycleSnapshot(sourceBefore),
        newOrderId,
        splitItems,
      },
    });
  });

  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);

  const sourceFull = (await loadOrderDetailRow(app.prisma, outletId, sourceOrderId))!;
  const newFull = (await loadOrderDetailRow(app.prisma, outletId, newOrderId))!;

  emitOrderStatusUpdated(outletId, {
    orderId: sourceOrderId,
    status: sourceFull.status,
    subtotal: money(sourceFull.subtotal),
    grandTotal: money(sourceFull.grandTotal),
    isOnHold: sourceFull.isOnHold,
    holdStartedAt: sourceFull.holdStartedAt?.toISOString() ?? null,
  });
  for (const payload of buildKotPayloadsForOrderDetail(newFull)) {
    emitOrderCreatedKotPayload(outletId, payload);
  }

  void notifyOwnerDashboardOrderCreate(app, user.merchant_id, outletId);

  return { source: serializeOrderDetail(sourceFull), newOrder: serializeOrderDetail(newFull) };
}

export async function fireCourse(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  course: "starter" | "main" | "dessert",
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const before = await loadOrderDetailRow(app.prisma, outletId, orderId);
  if (!before) throw new NotFoundError("Order not found");
  if (TERMINAL_LIFECYCLE.includes(before.status)) {
    throw new ValidationError("Cannot fire a course on a terminal order.");
  }

  const pendingCourse = before.items.filter(
    (it: OrderItemDetailRow) => it.course === course && it.kdsStatus === "pending",
  );
  if (!pendingCourse.length) {
    throw new ValidationError(
      `No pending items for course "${course}" on this order (or all are already sent).`,
    );
  }

  const now = new Date();
  const firedIds: string[] = [];

  await app.prisma.$transaction(async (tx) => {
    for (const it of pendingCourse) {
      await tx.orderItem.update({
        where: { id: it.id },
        data: { kdsStatus: "preparing", firedAt: now },
      });
      firedIds.push(it.id);
    }

    await tx.kitchenTicket.updateMany({
      where: { orderId, outletId, isActive: true, status: "received" },
      data: { status: "preparing" },
    });

    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "orders",
      action: "order_course_fired",
      entityId: orderId,
      metadata: {
        before_value: toLifecycleSnapshot(before),
        course,
        firedItemIds: firedIds,
      },
    });
  });

  await invalidateOrdersActiveCache(app, outletId);
  const full = (await loadOrderDetailRow(app.prisma, outletId, orderId))!;

  const firedSet = new Set(firedIds);
  for (const payload of buildKotPayloadsForOrderDetail(full, firedSet)) {
    emitKotFiredPayload(outletId, payload);
  }
  await invalidateKitchenQueueCache(app, outletId);

  emitOrderStatusUpdated(outletId, {
    orderId,
    status: full.status,
    subtotal: money(full.subtotal),
    grandTotal: money(full.grandTotal),
    isOnHold: full.isOnHold,
    holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
  });

  return serializeOrderDetail(full);
}

function serializeActiveListRow(o: {
  id: string;
  orderNo: number;
  orderType: OrderType;
  status: OrderStatus;
  subtotal: Prisma.Decimal;
  grandTotal: Prisma.Decimal;
  createdAt: Date;
  isOnHold: boolean;
  holdStartedAt: Date | null;
  table: { name: string } | null;
  staff: { fullName: string } | null;
  _count: { items: number };
}) {
  return {
    id: o.id,
    invoiceNumber: o.orderNo,
    serviceMode: o.orderType,
    status: o.status,
    tableName: o.table?.name ?? null,
    staffName: o.staff?.fullName ?? null,
    itemCount: o._count.items,
    totalAmount: money(o.grandTotal),
    createdAt: o.createdAt.toISOString(),
    isOnHold: o.isOnHold,
    holdStartedAt: o.holdStartedAt?.toISOString() ?? null,
  };
}

export async function listActiveOrdersCached(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const key = ordersActiveCacheKey(outletId);
  try {
    const raw = await app.redis.get(key);
    if (raw) {
      return JSON.parse(raw) as ReturnType<typeof serializeActiveListRow>[];
    }
  } catch {
    /* fall through */
  }

  const rows = await app.prisma.order.findMany({
    where: { outletId, isActive: true, status: { in: ACTIVE_ORDER_STATUSES } },
    orderBy: { createdAt: "desc" },
    include: {
      table: { select: { name: true } },
      staff: { select: { fullName: true } },
      _count: { select: { items: true } },
    },
  });

  const data = rows.map((o) => serializeActiveListRow(o));
  try {
    await app.redis.set(key, JSON.stringify(data), "EX", ORDERS_ACTIVE_CACHE_TTL_SECONDS);
  } catch {
    /* ignore */
  }
  return data;
}
