import type { OrderItemKdsStatus, OrderStatus, Prisma } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import bcrypt from "bcryptjs";
import type { OrderItemStatusUpdatedSocketPayload } from "@pos/shared";
import { config } from "../config.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { validateStatusTransition } from "../utils/orderStatus.js";
import { writeAuditLog } from "./audit.service.js";
import {
  getKitchenQueueCacheJson,
  invalidateKitchenQueueCache,
  kitchenQueueAllCacheKey,
  kitchenQueueCacheKey,
  setKitchenQueueCacheJson,
} from "./kitchen-queue-cache.service.js";
import {
  emitKdsOrderBumped,
  emitKdsOrderRecalled,
  emitKdsSlaBreached,
  emitOrderItemStatusUpdated,
} from "./order-socket.service.js";
import { tableNameOrModeFromOrder } from "../lib/kdsLabels.js";
import { resolveStaffId } from "./order.service.js";

const ACTIVE_TICKET_STATUSES = ["received", "preparing", "partially_ready", "ready"] as const;

const kitchenTicketInclude = {
  order: {
    select: {
      id: true,
      orderType: true,
      status: true,
      table: { select: { name: true } },
    },
  },
  orderItems: {
    where: { isActive: true },
    orderBy: { createdAt: "asc" as const },
    include: {
      menuItem: {
        select: {
          name: true,
          category: { select: { kitchenStation: true, slaMins: true } },
        },
      },
      menuVariant: { select: { name: true } },
      addons: {
        where: { isActive: true },
        include: { addonOption: { select: { name: true } } },
      },
    },
  },
} as const;

type KitchenTicketRow = {
  id: string;
  outletId: string;
  orderId: string;
  station: string | null;
  status: string;
  receivedAt: Date;
  readyAt: Date | null;
  bumpedAt: Date | null;
  order: {
    id: string;
    orderType: string;
    status: OrderStatus;
    table: { name: string } | null;
  };
  orderItems: Array<{
    id: string;
    quantity: number;
    notes: string | null;
    course: string | null;
    kdsStatus: OrderItemKdsStatus;
    menuItem: { name: string; category: { kitchenStation: string | null; slaMins: number | null } | null };
    menuVariant: { name: string } | null;
    addons: Array<{ addonOption: { name: string } }>;
  }>;
};

type SerializedKitchenOrder = {
  kitchenOrderId: string;
  orderId: string;
  serviceMode: string;
  tableNameOrMode: string;
  station: string | null;
  status: string;
  receivedAt: string;
  readyAt: string | null;
  bumpedAt: string | null;
  maxSlaMins: number;
  isUrgent: boolean;
  items: Array<{
    orderItemId: string;
    name: string;
    variantName: string | null;
    addonNames: string[];
    quantity: number;
    notes: string | null;
    course: string | null;
    status: OrderItemKdsStatus;
  }>;
};

function maxSlaMinsForTicket(ticket: KitchenTicketRow): number {
  let m = 0;
  for (const it of ticket.orderItems) {
    const sla = it.menuItem.category?.slaMins;
    if (sla != null && sla > m) m = sla;
  }
  return m;
}

function computeIsUrgent(receivedAt: Date, maxSlaMins: number, now: Date): boolean {
  if (maxSlaMins <= 0) return false;
  const elapsedMins = (now.getTime() - receivedAt.getTime()) / 60_000;
  return elapsedMins > maxSlaMins;
}

export function serializeKitchenOrder(ticket: KitchenTicketRow, now: Date): SerializedKitchenOrder {
  const station = ticket.station?.trim() || null;
  const maxSlaMins = maxSlaMinsForTicket(ticket);
  return {
    kitchenOrderId: ticket.id,
    orderId: ticket.orderId,
    serviceMode: ticket.order.orderType,
    tableNameOrMode: tableNameOrModeFromOrder(ticket.order),
    station,
    status: ticket.status,
    receivedAt: ticket.receivedAt.toISOString(),
    readyAt: ticket.readyAt?.toISOString() ?? null,
    bumpedAt: ticket.bumpedAt?.toISOString() ?? null,
    maxSlaMins,
    isUrgent: computeIsUrgent(ticket.receivedAt, maxSlaMins, now),
    items: ticket.orderItems
      .filter((it) => it.kdsStatus !== "cancelled")
      .map((it) => ({
        orderItemId: it.id,
        name: it.menuItem.name,
        variantName: it.menuVariant?.name ?? null,
        addonNames: it.addons.map((a) => a.addonOption.name),
        quantity: it.quantity,
        notes: it.notes,
        course: it.course,
        status: it.kdsStatus,
      })),
  };
}

function stripUrgentForCache(row: SerializedKitchenOrder): Omit<SerializedKitchenOrder, "isUrgent"> {
  const { isUrgent: _u, ...rest } = row;
  return rest;
}

function applyUrgentFromCache(row: Omit<SerializedKitchenOrder, "isUrgent">, now: Date): SerializedKitchenOrder {
  return {
    ...row,
    isUrgent: computeIsUrgent(new Date(row.receivedAt), row.maxSlaMins, now),
  };
}

/** Hide KDS rows once the check is closed for payment (`billed`), paid (`completed`), or voided (`cancelled`). */
const KITCHEN_QUEUE_ORDER_STATUSES_EXCLUDE: OrderStatus[] = ["billed", "completed", "cancelled"];

async function loadActiveTickets(
  prisma: FastifyInstance["prisma"],
  outletId: string,
  stationFilter?: string | null,
): Promise<KitchenTicketRow[]> {
  const stationNorm = stationFilter?.trim() || null;
  return prisma.kitchenTicket.findMany({
    where: {
      outletId,
      isActive: true,
      status: { in: [...ACTIVE_TICKET_STATUSES] },
      order: { isActive: true, status: { notIn: KITCHEN_QUEUE_ORDER_STATUSES_EXCLUDE } },
      ...(stationNorm ? { station: stationNorm } : {}),
    },
    orderBy: { receivedAt: "asc" },
    include: kitchenTicketInclude,
  }) as Promise<KitchenTicketRow[]>;
}

export async function getKitchenQueue(
  app: FastifyInstance,
  user: JwtUser,
  station?: string | null,
): Promise<unknown> {
  const outletId = requireOutletId(user);
  const now = new Date();

  const stationNorm = station?.trim() || null;
  const cacheKey = stationNorm ? kitchenQueueCacheKey(outletId, stationNorm) : kitchenQueueAllCacheKey(outletId);

  const cached = await getKitchenQueueCacheJson(app, cacheKey);
  if (cached) {
    const parsed = JSON.parse(cached) as { kind: "single" | "grouped"; payload: unknown };
    if (parsed.kind === "single") {
      const rows = parsed.payload as Array<Omit<SerializedKitchenOrder, "isUrgent">>;
      return rows.map((r) => applyUrgentFromCache(r, now));
    }
    const groups = parsed.payload as Array<{
      station: string | null;
      orders: Array<Omit<SerializedKitchenOrder, "isUrgent">>;
    }>;
    return groups.map((g) => ({
      station: g.station,
      orders: g.orders.map((o) => applyUrgentFromCache(o, now)),
    }));
  }

  if (stationNorm) {
    const tickets = await loadActiveTickets(app.prisma, outletId, stationNorm);
    const built = tickets.map((t) => stripUrgentForCache(serializeKitchenOrder(t, now)));
    await setKitchenQueueCacheJson(app, cacheKey, { kind: "single", payload: built });
    return tickets.map((t) => serializeKitchenOrder(t, now));
  }

  const tickets = await loadActiveTickets(app.prisma, outletId, null);
  const byStation = new Map<string | null, KitchenTicketRow[]>();
  for (const t of tickets) {
    const key = t.station?.trim() || null;
    const list = byStation.get(key) ?? [];
    list.push(t);
    byStation.set(key, list);
  }
  const grouped = [...byStation.entries()].map(([st, list]) => ({
    station: st,
    orders: list.map((t) => stripUrgentForCache(serializeKitchenOrder(t, now))),
  }));
  await setKitchenQueueCacheJson(app, cacheKey, { kind: "grouped", payload: grouped });

  return [...byStation.entries()].map(([st, list]) => ({
    station: st,
    orders: list.map((t) => serializeKitchenOrder(t, now)),
  }));
}

async function resolveActorId(app: FastifyInstance, user: JwtUser): Promise<string | null> {
  if (user.staff_id) return user.staff_id;
  try {
    return await resolveStaffId(app, user);
  } catch {
    return null;
  }
}

function assertKitchenTicketTransition(current: string, next: string): void {
  const ok =
    (current === "received" && next === "preparing") ||
    (current === "preparing" && (next === "partially_ready" || next === "ready")) ||
    (current === "partially_ready" && next === "ready");
  if (!ok) {
    throw new ValidationError(`Invalid kitchen ticket transition: ${current} → ${next}.`);
  }
}

/** When every active kitchen ticket for the order is `ready`, promote order preparing → ready. */
async function maybePromoteOrderToReady(tx: Prisma.TransactionClient, outletId: string, orderId: string) {
  const tickets = await tx.kitchenTicket.findMany({
    where: { orderId, outletId, isActive: true },
    select: { status: true, bumpedAt: true },
  });
  const active = tickets.filter((k) => !k.bumpedAt && k.status !== "bumped");
  if (active.length === 0) return;
  if (!active.every((k) => k.status === "ready")) return;

  const order = await tx.order.findFirst({ where: { id: orderId, outletId } });
  if (!order || order.status !== "preparing") return;
  const err = validateStatusTransition(order.status, "ready");
  if (err) return;
  await tx.order.update({ where: { id: orderId }, data: { status: "ready" } });
}

export async function patchKitchenTicketStatus(
  app: FastifyInstance,
  user: JwtUser,
  ticketId: string,
  nextStatus: string,
) {
  const outletId = requireOutletId(user);
  const actorId = await resolveActorId(app, user);

  const result = await app.prisma.$transaction(async (tx) => {
    const ticket = await tx.kitchenTicket.findFirst({
      where: { id: ticketId, outletId, isActive: true },
      include: kitchenTicketInclude,
    });
    if (!ticket) throw new NotFoundError("Kitchen order not found");
    assertKitchenTicketTransition(ticket.status, nextStatus);

    const now = new Date();
    const data: {
      status: string;
      readyAt?: Date | null;
    } = { status: nextStatus };
    if (nextStatus === "ready") {
      data.readyAt = now;
      await tx.orderItem.updateMany({
        where: {
          kitchenTicketId: ticketId,
          isActive: true,
          kdsStatus: "preparing",
        },
        data: { kdsStatus: "ready" },
      });
    }

    await tx.kitchenTicket.update({
      where: { id: ticketId },
      data,
    });

    await maybePromoteOrderToReady(tx, outletId, ticket.orderId);

    const updated = await tx.kitchenTicket.findFirst({
      where: { id: ticketId },
      include: kitchenTicketInclude,
    });
    const order = await tx.order.findFirst({ where: { id: ticket.orderId, outletId } });
    return { ticket: updated as KitchenTicketRow | null, order };
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId,
    module: "kitchen",
    action: "kitchen_ticket_status",
    entityId: ticketId,
    metadata: { to: nextStatus },
  });

  await invalidateKitchenQueueCache(app, outletId);

  const ticket = result.ticket;
  const order = result.order;
  if (!ticket) throw new NotFoundError("Kitchen order not found");

  const updatedItems = ticket.orderItems
    .filter((i) => i.kdsStatus !== "cancelled")
    .map((i) => ({ orderItemId: i.id, newStatus: i.kdsStatus }));

  const payload: OrderItemStatusUpdatedSocketPayload = {
    kitchenOrderId: ticket.id,
    orderId: ticket.orderId,
    newKitchenOrderStatus: ticket.status,
    updatedItems,
    orderIsReady: order?.status === "ready",
  };
  emitOrderItemStatusUpdated(outletId, payload);

  return serializeKitchenOrder(ticket, new Date());
}

export async function patchKitchenItemStatus(
  app: FastifyInstance,
  user: JwtUser,
  orderItemId: string,
  nextStatus: "preparing" | "ready",
) {
  const outletId = requireOutletId(user);
  const actorId = await resolveActorId(app, user);

  const result = await app.prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findFirst({
      where: { id: orderItemId, isActive: true, order: { outletId } },
      include: {
        order: { select: { id: true, outletId: true } },
        kitchenTicket: { include: kitchenTicketInclude },
      },
    });
    if (!item?.kitchenTicketId) throw new NotFoundError("Order item not linked to a kitchen ticket.");
    if (item.kdsStatus === "cancelled") throw new ValidationError("Item is cancelled.");

    await tx.orderItem.update({
      where: { id: orderItemId },
      data: { kdsStatus: nextStatus },
    });

    const ticketId = item.kitchenTicketId;
    const items = await tx.orderItem.findMany({
      where: { kitchenTicketId: ticketId, isActive: true },
      select: { kdsStatus: true },
    });
    const active = items.filter((i) => i.kdsStatus !== "cancelled");
    const pending = active.filter((i) => i.kdsStatus === "pending");
    const cooking = active.filter((i) => i.kdsStatus === "preparing");
    const done = active.filter((i) => i.kdsStatus === "ready" || i.kdsStatus === "served");
    const allReady =
      active.length > 0 &&
      pending.length === 0 &&
      cooking.length === 0 &&
      done.length === active.length;
    const someReadySomeCooking = done.length > 0 && cooking.length > 0;

    if (allReady) {
      await tx.kitchenTicket.update({
        where: { id: ticketId },
        data: { status: "ready", readyAt: new Date() },
      });
    } else if (someReadySomeCooking) {
      await tx.kitchenTicket.update({
        where: { id: ticketId },
        data: { status: "partially_ready" },
      });
    }

    await maybePromoteOrderToReady(tx, outletId, item.order.id);

    const ticket = await tx.kitchenTicket.findFirst({
      where: { id: ticketId },
      include: kitchenTicketInclude,
    });
    const orderRow = await tx.order.findFirst({ where: { id: item.order.id, outletId } });
    return { ticket: ticket as KitchenTicketRow | null, order: orderRow };
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId,
    module: "kitchen",
    action: "kitchen_item_status",
    entityId: orderItemId,
    metadata: { to: nextStatus },
  });

  await invalidateKitchenQueueCache(app, outletId);

  const ticket = result.ticket;
  const order = result.order;
  if (!ticket) throw new NotFoundError("Kitchen order not found");

  const updatedItems = [{ orderItemId, newStatus: nextStatus }];

  emitOrderItemStatusUpdated(outletId, {
    kitchenOrderId: ticket.id,
    orderId: ticket.orderId,
    newKitchenOrderStatus: ticket.status,
    updatedItems,
    orderIsReady: order?.status === "ready",
  });

  return { orderItemId, newStatus: nextStatus };
}

export async function bumpKitchenOrder(app: FastifyInstance, user: JwtUser, ticketId: string) {
  const outletId = requireOutletId(user);
  const actorId = await resolveActorId(app, user);

  const row = await app.prisma.kitchenTicket.findFirst({
    where: { id: ticketId, outletId, isActive: true },
  });
  if (!row) throw new NotFoundError("Kitchen order not found");
  if (row.status !== "ready") {
    throw new ValidationError("Only ready tickets can be bumped.");
  }

  const bumpedAt = new Date();
  await app.prisma.kitchenTicket.update({
    where: { id: ticketId },
    data: { status: "bumped", bumpedAt },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId,
    module: "kitchen",
    action: "kitchen_ticket_bumped",
    entityId: ticketId,
  });

  await invalidateKitchenQueueCache(app, outletId);

  emitKdsOrderBumped(outletId, {
    kitchenOrderId: ticketId,
    orderId: row.orderId,
    bumpedAt: bumpedAt.toISOString(),
  });

  return { kitchenOrderId: ticketId, orderId: row.orderId, bumpedAt: bumpedAt.toISOString() };
}

/** Sprint 23 — auto-bump active tickets for an order settled at the POS. */
export async function autoBumpOrderFromPos(app: FastifyInstance, outletId: string, orderId: string) {
  const activeTickets = await app.prisma.kitchenTicket.findMany({
    where: {
      orderId,
      outletId,
      status: { in: ["received", "preparing", "partially_ready", "ready"] },
      isActive: true,
    },
    select: { id: true },
  });

  if (activeTickets.length === 0) return;

  const bumpedAt = new Date();
  await app.prisma.kitchenTicket.updateMany({
    where: { id: { in: activeTickets.map((t) => t.id) } },
    data: { status: "bumped", bumpedAt },
  });

  await invalidateKitchenQueueCache(app, outletId);

  for (const t of activeTickets) {
    emitKdsOrderBumped(outletId, {
      kitchenOrderId: t.id,
      orderId,
      bumpedAt: bumpedAt.toISOString(),
    });
  }
}

export async function recallKitchenOrder(
  app: FastifyInstance,
  user: JwtUser,
  ticketId: string,
  reason: string | null,
) {
  const outletId = requireOutletId(user);
  const actorId = await resolveActorId(app, user);

  const row = await app.prisma.kitchenTicket.findFirst({
    where: { id: ticketId, outletId, isActive: true },
  });
  if (!row) throw new NotFoundError("Kitchen order not found");
  if (row.status !== "bumped") {
    throw new ValidationError("Only bumped tickets can be recalled.");
  }

  const recalledAt = new Date();
  await app.prisma.kitchenTicket.update({
    where: { id: ticketId },
    data: { status: "ready", bumpedAt: null, readyAt: recalledAt },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId,
    module: "kitchen",
    action: "kitchen_ticket_recalled",
    entityId: ticketId,
    metadata: { reason: reason ?? null },
  });

  await invalidateKitchenQueueCache(app, outletId);

  emitKdsOrderRecalled(outletId, {
    kitchenOrderId: ticketId,
    orderId: row.orderId,
    recalledAt: recalledAt.toISOString(),
    reason: reason?.trim() || null,
  });

  return { kitchenOrderId: ticketId, orderId: row.orderId, recalledAt: recalledAt.toISOString() };
}

const REFRESH_PREFIX = "refresh";
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7;

export async function loginKitchenWithPin(
  app: FastifyInstance,
  kitchenPin: string,
  outletId?: string,
): Promise<{ accessToken: string; refreshToken: string; outletName: string }> {
  let outlet: { id: string; merchantId: string; name: string };

  if (outletId) {
    const row = await app.prisma.outlet.findFirst({
      where: { id: outletId, isActive: true },
      select: { id: true, merchantId: true, name: true, preferences: { select: { kitchenPin: true } } },
    });
    if (!row?.preferences?.kitchenPin) {
      throw new ForbiddenError("Kitchen PIN is not configured for this outlet.");
    }
    const ok = await bcrypt.compare(kitchenPin, row.preferences.kitchenPin);
    if (!ok) throw new ForbiddenError("Invalid kitchen PIN.");
    outlet = { id: row.id, merchantId: row.merchantId, name: row.name };
  } else {
    const prefs = await app.prisma.outletPreferences.findMany({
      where: {
        isActive: true,
        kitchenPin: { not: null },
        outlet: { isActive: true },
      },
      select: {
        kitchenPin: true,
        outlet: { select: { id: true, merchantId: true, name: true } },
      },
    });

    const matches: { id: string; merchantId: string; name: string }[] = [];
    for (const p of prefs) {
      if (!p.kitchenPin) continue;
      const ok = await bcrypt.compare(kitchenPin, p.kitchenPin);
      if (ok) matches.push(p.outlet);
    }

    if (matches.length === 0) {
      throw new ForbiddenError("Invalid kitchen PIN.");
    }
    if (matches.length > 1) {
      throw new ConflictError(
        "This PIN matches more than one outlet. Use a unique kitchen PIN per outlet, or sign in from outlet settings with an outlet ID.",
      );
    }
    outlet = matches[0]!;
  }

  const user: JwtUser = {
    merchant_id: outlet.merchantId,
    outlet_id: outlet.id,
    staff_id: null,
    role: "kitchen_staff",
    register_id: null,
    kds_only: true,
    kds: true,
  };

  const subject = `kds:${outlet.id}`;
  const accessToken = await app.jwt.sign(user, {
    sub: subject,
    expiresIn: "24h",
  });
  const refreshToken = await app.jwt.sign(user, {
    sub: subject,
    expiresIn: config.JWT_REFRESH_EXPIRY,
  });

  const key = `${REFRESH_PREFIX}:${subject}`;
  await app.redis.set(key, refreshToken, "EX", REFRESH_TTL_SECONDS);

  return { accessToken, refreshToken, outletName: outlet.name };
}

/** Sprint 18 — KOT reprint payload for browser print / manager. */
export async function getKotPrintPayload(app: FastifyInstance, user: JwtUser, kitchenOrderId: string) {
  const outletId = requireOutletId(user);
  const ticket = await app.prisma.kitchenTicket.findFirst({
    where: { id: kitchenOrderId, outletId, isActive: true },
    include: {
      outlet: { select: { name: true } },
      order: {
        select: {
          id: true,
          orderType: true,
          createdAt: true,
          table: { select: { name: true } },
        },
      },
      orderItems: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        include: {
          menuItem: { select: { name: true } },
          menuVariant: { select: { name: true } },
          addons: { where: { isActive: true }, include: { addonOption: { select: { name: true } } } },
        },
      },
    },
  });
  if (!ticket) throw new NotFoundError("Kitchen order not found");

  const firedTimes = ticket.orderItems.map((i) => i.firedAt).filter(Boolean) as Date[];
  const firedAt =
    firedTimes.length > 0 ? new Date(Math.min(...firedTimes.map((d) => d.getTime()))) : ticket.receivedAt;

  const kotNumber = ticket.id.slice(-6).toUpperCase();

  return {
    kotNumber,
    orderId: ticket.orderId,
    tableNameOrMode: tableNameOrModeFromOrder(ticket.order),
    serviceMode: ticket.order.orderType,
    createdAt: ticket.order.createdAt.toISOString(),
    firedAt: firedAt.toISOString(),
    station: ticket.station,
    outletName: ticket.outlet.name,
    items: ticket.orderItems.map((it) => ({
      itemName: it.menuItem.name,
      variantName: it.menuVariant?.name ?? null,
      addons: it.addons.map((a) => a.addonOption.name).join(", ") || null,
      quantity: it.quantity,
      notes: it.notes,
      course: it.course,
    })),
  };
}

/** BullMQ job: emit SLA breach for tickets that crossed SLA in the last 60s. */
export async function runKdsSlaScan(app: FastifyInstance): Promise<void> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - 60_000);

  const tickets = await app.prisma.kitchenTicket.findMany({
    where: {
      isActive: true,
      status: { in: [...ACTIVE_TICKET_STATUSES] },
    },
    include: kitchenTicketInclude,
  });

  for (const t of tickets as KitchenTicketRow[]) {
    const sla = maxSlaMinsForTicket(t);
    if (sla <= 0) continue;
    const breachAt = new Date(t.receivedAt.getTime() + sla * 60_000);
    if (breachAt > now || breachAt < windowStart) continue;

    emitKdsSlaBreached(t.outletId, {
      kitchenOrderId: t.id,
      orderId: t.orderId,
      tableNameOrMode: tableNameOrModeFromOrder(t.order),
      breachedAt: breachAt.toISOString(),
      slaMins: sla,
    });
  }
}
