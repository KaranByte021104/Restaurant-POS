import { Prisma, type OrderStatus, type OrderType } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import {
  emitSerializedTable,
  invalidateTablesCache,
  setTableOccupiedInTransaction,
} from "./table.service.js";
import {
  emitKotFiredPayload,
  emitOrderCreatedKotPayload,
  emitOrderStatusUpdated,
} from "./order-socket.service.js";
import { invalidateOrdersActiveCache } from "./order-lifecycle.service.js";
import { invalidateKitchenQueueCache } from "./kitchen-queue-cache.service.js";
import { buildKotPayloadsForOrderDetail } from "./kot-payload.service.js";
import {
  money,
  orderDetailInclude,
  serializeOrderDetail,
  type OrderDetailRow,
} from "./order-payload.js";
import { validateStatusTransition } from "../utils/orderStatus.js";
import { applyBOMDeductions } from "./inventory-bom-deduction.service.js";
import { applyPromoRulesInTransaction, type PromoApplySummary } from "./promo-apply.service.js";
import { getActivePromoRulesForEngineCached } from "./promo-rules.service.js";
import { validateAndNormalizeOrderCustomFieldValues } from "./outlet-custom-fields.service.js";
import { getOutletPreferences } from "./preferences.service.js";
import { writeAuditLog } from "./audit.service.js";
import {
  notifyOwnerDashboardOrderComplete,
  notifyOwnerDashboardOrderCreate,
} from "./owner-dashboard-hooks.service.js";
import { awardLoyaltyPoints } from "./loyalty.service.js";
import { invalidateInvoiceCache } from "./invoice-cache.service.js";


const DEFAULT_KITCHEN_STATION = "Main Kitchen";

const ORDER_TYPES: Record<string, OrderType> = {
  dine_in: "dine_in",
  takeaway: "takeaway",
  delivery: "delivery",
};

const ITEM_EDITABLE_ORDER_STATUSES: OrderStatus[] = ["created", "sent_to_kitchen"];

/** Staff may add/remove promo rules until the order is billed or terminal. */
const STAFF_PROMO_PICK_EDITABLE_STATUSES: OrderStatus[] = [
  "created",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
];

const COURSE_VALUES = new Set(["starter", "main", "dessert"]);

export type CreateOrderItemInput = {
  menuItemId: string;
  variantId?: string | null;
  quantity: number;
  addons?: string[];
  notes?: string | null;
  course?: string | null;
};

export type CreateOrderInput = {
  serviceMode: keyof typeof ORDER_TYPES;
  tableId?: string | null;
  customerId?: string | null;
  notes?: string | null;
  items: CreateOrderItemInput[];
  /** Extended Sprint 14 — outlet custom fields keyed by field id */
  customFieldValues?: Record<string, unknown>;
  /** Waiter-selected staff-opt-in promo rule ids (validated server-side). */
  staffSelectedPromoRuleIds?: string[];
};

import { resolveStaffId } from "./staff-order-context.service.js";

export { resolveStaffId };

export async function assertRegisterShiftOpen(app: FastifyInstance, user: JwtUser) {
  /** Merchant owners use the POS without a selected register; staff still require an open shift. */
  if (user.role === "owner") return;

  const outletId = requireOutletId(user);
  if (!user.register_id) {
    throw new ForbiddenError("A register must be selected to create or modify orders.");
  }
  const shift = await app.prisma.shift.findFirst({
    where: {
      registerId: user.register_id,
      outletId,
      status: "open",
      isActive: true,
    },
    select: { id: true },
  });
  if (!shift) throw new ConflictError("No open shift for this register.");
}

/** For new orders: tie to the user’s register when set; owners without a register attach to any open shift or leave both null. */
async function resolveRegisterAndShiftForNewOrder(
  app: FastifyInstance,
  user: JwtUser,
  outletId: string,
): Promise<{ registerId: string | null; shiftId: string | null }> {
  if (user.register_id) {
    const shift = await app.prisma.shift.findFirst({
      where: {
        registerId: user.register_id,
        outletId,
        status: "open",
        isActive: true,
      },
      select: { id: true },
    });
    if (shift) return { registerId: user.register_id, shiftId: shift.id };
    if (user.role === "owner") {
      const fallback = await app.prisma.shift.findFirst({
        where: { outletId, status: "open", isActive: true },
        select: { id: true, registerId: true },
        orderBy: { openedAt: "desc" },
      });
      return fallback
        ? { registerId: fallback.registerId, shiftId: fallback.id }
        : { registerId: null, shiftId: null };
    }
    throw new ConflictError("No open shift for this register.");
  }
  if (user.role === "owner") {
    const s = await app.prisma.shift.findFirst({
      where: { outletId, status: "open", isActive: true },
      select: { id: true, registerId: true },
      orderBy: { openedAt: "desc" },
    });
    return s ? { registerId: s.registerId, shiftId: s.id } : { registerId: null, shiftId: null };
  }
  throw new ForbiddenError("A register must be selected to create or modify orders.");
}

function dec(n: number | Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(typeof n === "number" ? n.toFixed(2) : n.toString());
}

function emitOrderStatusFromFull(outletId: string, full: OrderDetailRow) {
  emitOrderStatusUpdated(outletId, {
    orderId: full.id,
    status: full.status,
    subtotal: money(full.subtotal),
    grandTotal: money(full.grandTotal),
    isOnHold: full.isOnHold,
    holdStartedAt: full.holdStartedAt?.toISOString() ?? null,
  });
}

// Updated Sprint 15 — duplicate window from cached preferences helper.
async function loadDuplicateWindowMinutes(app: FastifyInstance, outletId: string): Promise<number> {
  const prefs = await getOutletPreferences(app, outletId);
  return prefs?.duplicateOrderWindowMinutes ?? 5;
}

type MenuItemForOrder = Prisma.MenuItemGetPayload<{
  include: {
    category: true;
    variants: true;
    schedules: true;
    addonGroups: {
      include: {
        addonGroup: { include: { options: true } };
      };
    };
  };
}>;

function assertItemAvailable(item: MenuItemForOrder, label: string) {
  if (!item.isActive) {
    throw new ValidationError(`Menu item "${label}" is not available (inactive).`);
  }
  if (!item.isAvailable) {
    throw new ValidationError(`Menu item "${label}" is off the menu.`);
  }
}

async function sanitizeStaffPromoPicks(
  prisma: Prisma.TransactionClient | FastifyInstance["prisma"],
  outletId: string,
  requested: string[] | undefined,
): Promise<string[]> {
  if (!requested?.length) return [];
  const unique = [...new Set(requested)];
  const rows = await prisma.promoRule.findMany({
    where: {
      outletId,
      id: { in: unique },
      status: "active",
    },
    select: { id: true },
  });
  const allowed = new Set(rows.map((r) => r.id));
  return unique.filter((id) => allowed.has(id));
}

function validateAddonsForItem(item: MenuItemForOrder, selectedAddonOptionIds: string[], label: string) {
  const linked = item.addonGroups.filter((g) => g.isActive && g.addonGroup.isActive);
  const optionToGroup = new Map<string, string>();
  for (const mig of linked) {
    for (const opt of mig.addonGroup.options) {
      if (opt.isActive) optionToGroup.set(opt.id, mig.addonGroupId);
    }
  }

  const countByGroup = new Map<string, number>();
  for (const oid of selectedAddonOptionIds) {
    const gid = optionToGroup.get(oid);
    if (!gid) {
      throw new ValidationError(`Addon option is not valid for "${label}".`);
    }
    countByGroup.set(gid, (countByGroup.get(gid) ?? 0) + 1);
  }

  for (const mig of linked) {
    const g = mig.addonGroup;
    const c = countByGroup.get(mig.addonGroupId) ?? 0;
    if (g.isRequired && c < g.minSelect) {
      throw new ValidationError(`Addon group "${g.name}" on "${label}" requires at least ${g.minSelect} selection(s).`);
    }
    if (c < g.minSelect) {
      throw new ValidationError(`Addon group "${g.name}" on "${label}" requires at least ${g.minSelect} selection(s).`);
    }
    if (c > g.maxSelect) {
      throw new ValidationError(`Addon group "${g.name}" on "${label}" allows at most ${g.maxSelect} selection(s).`);
    }
  }

  for (const oid of selectedAddonOptionIds) {
    const gid = optionToGroup.get(oid)!;
    const g = linked.find((x) => x.addonGroupId === gid)?.addonGroup;
    const opt = g?.options.find((o) => o.id === oid);
    if (!opt?.isActive) {
      throw new ValidationError(`Addon option is not valid for "${label}".`);
    }
  }
}

type BuiltLine = {
  menuItemId: string;
  menuVariantId: string | null;
  quantity: number;
  notes: string | null;
  course: string | null;
  station: string;
  unitPrice: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
  addons: Array<{ addonOptionId: string; unitPrice: Prisma.Decimal }>;
};

async function buildLinesFromInputs(
  prisma: Prisma.TransactionClient | FastifyInstance["prisma"],
  outletId: string,
  outletTimezone: string,
  rawItems: CreateOrderItemInput[],
): Promise<BuiltLine[]> {
  if (!rawItems.length) throw new ValidationError("Order must include at least one item.");

  const menuItemIds = [...new Set(rawItems.map((i) => i.menuItemId))];
  const rows = await prisma.menuItem.findMany({
    where: { id: { in: menuItemIds }, outletId, isActive: true },
    include: {
      category: true,
      variants: { where: { isActive: true } },
      schedules: { where: { isActive: true } },
      addonGroups: {
        where: { isActive: true },
        include: {
          addonGroup: { include: { options: { where: { isActive: true } } } },
        },
      },
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));

  const built: BuiltLine[] = [];
  for (const line of rawItems) {
    if (line.quantity < 1) throw new ValidationError("Each item must have quantity at least 1.");
    const item = byId.get(line.menuItemId);
    if (!item) {
      throw new ValidationError(`Menu item not found: ${line.menuItemId}`);
    }
    assertItemAvailable(item as MenuItemForOrder, item.name);

    let menuVariantId: string | null = null;
    let unitBase = dec(item.basePrice);
    if (line.variantId) {
      const v = item.variants.find((x) => x.id === line.variantId);
      if (!v) {
        throw new ValidationError(`Variant does not belong to menu item "${item.name}".`);
      }
      menuVariantId = v.id;
      unitBase = dec(v.price);
    }

    const addonIds = line.addons ?? [];
    validateAddonsForItem(item as MenuItemForOrder, addonIds, item.name);

    const addonRows: Array<{ addonOptionId: string; unitPrice: Prisma.Decimal }> = [];
    let addonUnitSum = new Prisma.Decimal(0);
    for (const oid of addonIds) {
      let opt: { id: string; price: Prisma.Decimal } | undefined;
      for (const mig of item.addonGroups) {
        opt = mig.addonGroup.options.find((o) => o.id === oid);
        if (opt) break;
      }
      if (!opt) throw new ValidationError(`Invalid addon for "${item.name}".`);
      const p = dec(opt.price);
      addonRows.push({ addonOptionId: oid, unitPrice: p });
      addonUnitSum = addonUnitSum.add(p);
    }

    const unitPrice = unitBase.add(addonUnitSum);
    const lineTotal = unitPrice.mul(line.quantity);

    let course: string | null = line.course?.trim() || null;
    if (course && !COURSE_VALUES.has(course)) {
      throw new ValidationError(`Invalid course "${course}". Use starter, main, or dessert.`);
    }

    const stationRaw = item.category?.kitchenStation?.trim();
    const station = stationRaw && stationRaw.length > 0 ? stationRaw : DEFAULT_KITCHEN_STATION;

    built.push({
      menuItemId: item.id,
      menuVariantId,
      quantity: line.quantity,
      notes: line.notes?.trim() || null,
      course,
      station,
      unitPrice,
      lineTotal,
      addons: addonRows,
    });
  }
  return built;
}

function groupStations(lines: BuiltLine[]): string[] {
  return [...new Set(lines.map((l) => l.station))];
}

async function ensureKitchenTicketsForStations(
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
      data: {
        outletId,
        orderId,
        station,
        status,
      },
      select: { id: true },
    });
    map.set(station, kt.id);
  }
  return map;
}

function serializeOrderListRow(o: {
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

export async function listOrders(
  app: FastifyInstance,
  user: JwtUser,
  query: {
    status?: OrderStatus;
    statuses?: OrderStatus[];
    serviceMode?: OrderType;
    tableId?: string;
    staffId?: string;
    dateFrom?: string;
    dateTo?: string;
    onHold?: boolean;
    page?: number;
    pageSize?: number;
  },
) {
  const outletId = requireOutletId(user);
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const where: Prisma.OrderWhereInput = { outletId, isActive: true };
  if (query.statuses?.length) {
    where.status = { in: query.statuses };
  } else if (query.status) {
    where.status = query.status;
  }
  if (query.serviceMode) where.orderType = query.serviceMode;
  if (query.tableId) where.tableId = query.tableId;
  if (query.staffId) where.staffId = query.staffId;
  if (query.onHold !== undefined) where.isOnHold = query.onHold;
  if (query.dateFrom || query.dateTo) {
    where.createdAt = {};
    if (query.dateFrom) where.createdAt.gte = new Date(query.dateFrom);
    if (query.dateTo) where.createdAt.lte = new Date(query.dateTo);
  }

  const [total, rows] = await Promise.all([
    app.prisma.order.count({ where }),
    app.prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        table: { select: { name: true } },
        staff: { select: { fullName: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  return {
    data: rows.map((o) =>
      serializeOrderListRow({
        ...o,
        _count: { items: o._count.items },
      }),
    ),
    page,
    pageSize,
    total,
  };
}

export async function getOrderDetail(app: FastifyInstance, user: JwtUser, orderId: string) {
  const outletId = requireOutletId(user);
  const o = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: orderDetailInclude,
  });
  if (!o) throw new NotFoundError("Order not found");
  return serializeOrderDetail(o);
}

function serializeOrderForSocket(o: OrderDetailRow) {
  return serializeOrderDetail(o);
}

export async function createOrder(app: FastifyInstance, user: JwtUser, input: CreateOrderInput, outletTimezone: string) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const orderType = ORDER_TYPES[input.serviceMode];
  if (!orderType) throw new ValidationError("Invalid serviceMode.");

  if (input.serviceMode === "dine_in") {
    if (!input.tableId) throw new ValidationError("tableId is required for dine_in orders.");
    const table = await app.prisma.diningTable.findFirst({
      where: { id: input.tableId, outletId, isActive: true },
    });
    if (!table) throw new NotFoundError("Table not found");
    const ALLOWED_FOR_NEW_ORDER = ["available", "reserved", "cleaning"];
    const canSeatIntoExistingOccupied = table.status === "occupied" && !table.currentOrderId;
    if (!ALLOWED_FOR_NEW_ORDER.includes(table.status) && !canSeatIntoExistingOccupied) {
      throw new ConflictError(`Table is not available (status: ${table.status}).`);
    }
  } else if (input.tableId) {
    throw new ValidationError("tableId must not be set unless serviceMode is dine_in.");
  }

  if (input.customerId) {
    const cust = await app.prisma.customer.findFirst({
      where: { id: input.customerId, merchantId: user.merchant_id, isActive: true },
    });
    if (!cust) throw new NotFoundError("Customer not found");
  }

  const lines = await buildLinesFromInputs(app.prisma, outletId, outletTimezone, input.items);
  const stations = groupStations(lines);
  const subtotal = lines.reduce((s, l) => s.add(l.lineTotal), new Prisma.Decimal(0));
  const grandTotal = subtotal;

  const dupWindowMin = await loadDuplicateWindowMinutes(app, outletId);
  const dupSince = new Date(Date.now() - dupWindowMin * 60_000);

  const { registerId: orderRegisterId, shiftId: orderShiftId } = await resolveRegisterAndShiftForNewOrder(
    app,
    user,
    outletId,
  );

  const customFieldValues = await validateAndNormalizeOrderCustomFieldValues(
    app.prisma,
    outletId,
    input.serviceMode as OrderType,
    input.customFieldValues,
  );
  const promoRules = await getActivePromoRulesForEngineCached(app, outletId);
  const staffPromoPickIds = await sanitizeStaffPromoPicks(app.prisma, outletId, input.staffSelectedPromoRuleIds);

  const { orderId, promoApplied } = await app.prisma.$transaction(async (tx) => {
    const agg = await tx.order.aggregate({
      where: { outletId },
      _max: { orderNo: true },
    });
    const orderNo = (agg._max.orderNo ?? 0) + 1;

    const order = await tx.order.create({
      data: {
        outletId,
        tableId: input.serviceMode === "dine_in" ? input.tableId! : null,
        staffId,
        customerId: input.customerId ?? null,
        registerId: orderRegisterId,
        shiftId: orderShiftId,
        orderType,
        status: "created",
        orderNo,
        notes: input.notes?.trim() || null,
        subtotal,
        grandTotal,
        discountTotal: new Prisma.Decimal(0),
        taxTotal: new Prisma.Decimal(0),
        customFieldValues:
          customFieldValues === Prisma.JsonNull ? Prisma.JsonNull : customFieldValues,
        staffPromoPickIds,
      },
    });

    const ticketMap = await ensureKitchenTicketsForStations(tx, outletId, order.id, stations, "received");

    for (const line of lines) {
      const kitchenTicketId = ticketMap.get(line.station)!;
      const row = await tx.orderItem.create({
        data: {
          orderId: order.id,
          menuItemId: line.menuItemId,
          menuVariantId: line.menuVariantId,
          kitchenTicketId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
          notes: line.notes,
          course: line.course,
          kdsStatus: "pending",
        },
      });
      for (const ad of line.addons) {
        await tx.orderItemAddon.create({
          data: {
            orderItemId: row.id,
            addonOptionId: ad.addonOptionId,
            unitPrice: ad.unitPrice,
          },
        });
      }
    }

    if (input.serviceMode === "dine_in") {
      await setTableOccupiedInTransaction(tx, outletId, input.tableId!, order.id);
    }
    if (input.customerId) {
      await tx.customer.update({
        where: { id: input.customerId },
        data: { lastSeenAt: new Date() },
      });
    }

    // Added Sprint 14 — automatic promos (loads rules outside transaction via cache).
    const promoApplied = await applyPromoRulesInTransaction(tx, {
      orderId: order.id,
      orderType,
      outletTimezone,
      rules: promoRules,
      staffSelectedPromoRuleIds: staffPromoPickIds,
    });

    await tx.auditLog.create({
      data: {
        merchantId: user.merchant_id,
        actorId: staffId,
        module: "orders",
        action: "order_created",
        entityId: order.id,
        metadata: { orderNo, serviceMode: input.serviceMode, itemCount: lines.length },
      },
    });

    return { orderId: order.id, promoApplied };
  });

  let warning: string | undefined;
  if (input.serviceMode === "dine_in" && input.tableId) {
    const otherRecent = await app.prisma.order.count({
      where: {
        outletId,
        staffId,
        tableId: input.tableId,
        createdAt: { gte: dupSince },
        id: { not: orderId },
      },
    });
    if (otherRecent > 0) {
      warning = "possible_duplicate";
      app.log.info({ orderId, outletId, staffId, tableId: input.tableId }, "possible_duplicate_order");
    }
  }

  await invalidateTablesCache(app, outletId);
  if (input.serviceMode === "dine_in" && input.tableId) {
    await emitSerializedTable(app, outletId, input.tableId);
  }

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found after create");
  for (const payload of buildKotPayloadsForOrderDetail(full)) {
    emitOrderCreatedKotPayload(outletId, payload);
  }
  void notifyOwnerDashboardOrderCreate(app, user.merchant_id, outletId);
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);

  const body = {
    ...serializeOrderDetail(full),
    ...(warning ? { warning } : {}),
    ...(promoApplied.length > 0 ? { promoApplied } : {}),
  };
  return body;
}

function assertOrderAllowsItemEdits(status: OrderStatus) {
  if (!ITEM_EDITABLE_ORDER_STATUSES.includes(status)) {
    throw new ConflictError("Items cannot be changed while the order is in this status.");
  }
}

function assertOrderAllowsStaffPromoPicks(status: OrderStatus) {
  if (!STAFF_PROMO_PICK_EDITABLE_STATUSES.includes(status)) {
    throw new ConflictError("Promos cannot be changed while the order is in this status.");
  }
}

export async function addOrderItems(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  items: CreateOrderItemInput[],
  outletTimezone: string,
  opts?: { staffSelectedPromoRuleIds?: string[] },
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const lines = await buildLinesFromInputs(app.prisma, outletId, outletTimezone, items);
  const promoRules = await getActivePromoRulesForEngineCached(app, outletId);

  const promoApplied = await app.prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, outletId, isActive: true },
      select: {
        id: true,
        status: true,
        orderType: true,
        staffPromoPickIds: true,
      },
    });
    if (!order) throw new NotFoundError("Order not found");
    assertOrderAllowsItemEdits(order.status);

    let staffPicks = order.staffPromoPickIds ?? [];
    if (opts?.staffSelectedPromoRuleIds !== undefined) {
      staffPicks = await sanitizeStaffPromoPicks(tx, outletId, opts.staffSelectedPromoRuleIds);
      await tx.order.update({
        where: { id: orderId },
        data: { staffPromoPickIds: staffPicks },
      });
    }

    const stations = groupStations(lines);
    const ticketMap = await ensureKitchenTicketsForStations(
      tx,
      outletId,
      orderId,
      stations,
      order.status === "sent_to_kitchen" ? "preparing" : "received",
    );

    for (const line of lines) {
      const kitchenTicketId = ticketMap.get(line.station)!;
      const row = await tx.orderItem.create({
        data: {
          orderId,
          menuItemId: line.menuItemId,
          menuVariantId: line.menuVariantId,
          kitchenTicketId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
          notes: line.notes,
          course: line.course,
          kdsStatus: order.status === "sent_to_kitchen" ? "preparing" : "pending",
        },
      });
      for (const ad of line.addons) {
        await tx.orderItemAddon.create({
          data: {
            orderItemId: row.id,
            addonOptionId: ad.addonOptionId,
            unitPrice: ad.unitPrice,
          },
        });
      }
    }

    // Added Sprint 14
    const applied = await applyPromoRulesInTransaction(tx, {
      orderId,
      orderType: order.orderType,
      outletTimezone,
      rules: promoRules,
      staffSelectedPromoRuleIds: staffPicks,
    });

    await tx.auditLog.create({
      data: {
        merchantId: user.merchant_id,
        actorId: staffId,
        module: "orders",
        action: "order_items_added",
        entityId: orderId,
        metadata: { count: lines.length },
      },
    });
    return applied;
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");
  emitOrderStatusFromFull(outletId, full);
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);
  return {
    ...serializeOrderDetail(full),
    ...(promoApplied.length > 0 ? { promoApplied } : {}),
  };
}

export async function patchOrderItem(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  itemId: string,
  patch: { quantity?: number; notes?: string | null },
  outletTimezone: string,
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const promoRules = await getActivePromoRulesForEngineCached(app, outletId);

  let promoApplied: PromoApplySummary[] = [];
  await app.prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, outletId, isActive: true },
      select: { id: true, status: true, orderType: true, staffPromoPickIds: true },
    });
    if (!order) throw new NotFoundError("Order not found");
    assertOrderAllowsItemEdits(order.status);

    const item = await tx.orderItem.findFirst({
      where: { id: itemId, orderId, isActive: true },
    });
    if (!item) throw new NotFoundError("Order line not found");
    if (item.kdsStatus !== "pending") {
      throw new ConflictError("Only items still pending for the kitchen can be edited.");
    }

    const qty = patch.quantity ?? item.quantity;
    if (qty < 1) throw new ValidationError("quantity must be at least 1.");
    const unitPrice = item.unitPrice;
    const lineTotal = dec(unitPrice).mul(qty);

    await tx.orderItem.update({
      where: { id: itemId },
      data: {
        quantity: qty,
        lineTotal,
        notes: patch.notes !== undefined ? patch.notes?.trim() || null : item.notes,
      },
    });

    // Added Sprint 14
    promoApplied = await applyPromoRulesInTransaction(tx, {
      orderId,
      orderType: order.orderType,
      outletTimezone,
      rules: promoRules,
      staffSelectedPromoRuleIds: order.staffPromoPickIds ?? [],
    });

    await tx.auditLog.create({
      data: {
        merchantId: user.merchant_id,
        actorId: staffId,
        module: "orders",
        action: "order_item_updated",
        entityId: itemId,
        metadata: { orderId, patch },
      },
    });
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");
  emitOrderStatusFromFull(outletId, full);
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);
  return {
    ...serializeOrderDetail(full),
    ...(promoApplied.length > 0 ? { promoApplied } : {}),
  };
}

export async function deleteOrderItem(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  itemId: string,
  reason: string,
  outletTimezone: string,
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const trimmedReason = reason.trim();
  if (!trimmedReason) throw new ValidationError("reason is required.");
  const promoRules = await getActivePromoRulesForEngineCached(app, outletId);

  let promoApplied: PromoApplySummary[] = [];
  await app.prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, outletId, isActive: true },
      select: { id: true, status: true, orderType: true, staffPromoPickIds: true },
    });
    if (!order) throw new NotFoundError("Order not found");
    assertOrderAllowsItemEdits(order.status);

    const item = await tx.orderItem.findFirst({
      where: { id: itemId, orderId, isActive: true },
      include: {
        menuItem: { select: { name: true } },
        addons: { where: { isActive: true }, select: { addonOptionId: true } },
      },
    });
    if (!item) throw new NotFoundError("Order line not found");
    if (item.kdsStatus !== "pending") {
      throw new ConflictError("Only items still pending for the kitchen can be removed.");
    }

    await tx.orderItemAddon.updateMany({ where: { orderItemId: itemId }, data: { isActive: false } });
    await tx.orderItem.update({ where: { id: itemId }, data: { isActive: false } });

    // Added Sprint 14
    promoApplied = await applyPromoRulesInTransaction(tx, {
      orderId,
      orderType: order.orderType,
      outletTimezone,
      rules: promoRules,
      staffSelectedPromoRuleIds: order.staffPromoPickIds ?? [],
    });

    await tx.auditLog.create({
      data: {
        merchantId: user.merchant_id,
        actorId: staffId,
        module: "orders",
        action: "order_item_removed",
        entityId: itemId,
        metadata: {
          orderId,
          before_value: {
            menuItemName: item.menuItem.name,
            quantity: item.quantity,
            unitPrice: money(item.unitPrice),
            lineTotal: money(item.lineTotal),
            addons: item.addons.map((a) => a.addonOptionId),
          },
          reason: trimmedReason,
        },
      },
    });
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");
  emitOrderStatusFromFull(outletId, full);
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);
  return {
    ...serializeOrderDetail(full),
    ...(promoApplied.length > 0 ? { promoApplied } : {}),
  };
}

export async function patchOrderStaffPromoPicks(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  staffSelectedPromoRuleIds: string[],
  outletTimezone: string,
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const picks = await sanitizeStaffPromoPicks(app.prisma, outletId, staffSelectedPromoRuleIds);
  const promoRules = await getActivePromoRulesForEngineCached(app, outletId);

  let promoApplied: PromoApplySummary[] = [];
  await app.prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, outletId, isActive: true },
      select: { id: true, status: true, orderType: true },
    });
    if (!order) throw new NotFoundError("Order not found");
    assertOrderAllowsStaffPromoPicks(order.status);

    await tx.order.update({
      where: { id: orderId },
      data: { staffPromoPickIds: picks },
    });

    promoApplied = await applyPromoRulesInTransaction(tx, {
      orderId,
      orderType: order.orderType,
      outletTimezone,
      rules: promoRules,
      staffSelectedPromoRuleIds: picks,
    });

    await tx.auditLog.create({
      data: {
        merchantId: user.merchant_id,
        actorId: staffId,
        module: "orders",
        action: "order_staff_promo_picks_updated",
        entityId: orderId,
        metadata: { pickCount: picks.length },
      },
    });
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");
  emitOrderStatusFromFull(outletId, full);
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);
  return {
    ...serializeOrderDetail(full),
    ...(promoApplied.length > 0 ? { promoApplied } : {}),
  };
}

export async function patchOrderStatus(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  nextStatus: OrderStatus,
) {
  await assertRegisterShiftOpen(app, user);
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  await app.prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, outletId, isActive: true },
    });
    if (!order) throw new NotFoundError("Order not found");

    const err = validateStatusTransition(order.status, nextStatus);
    if (err) throw new ValidationError(err);

    await tx.order.update({
      where: { id: orderId },
      data: { status: nextStatus },
    });

    if (nextStatus === "sent_to_kitchen") {
      await tx.orderItem.updateMany({
        where: { orderId, isActive: true, kdsStatus: "pending" },
        data: { kdsStatus: "preparing" },
      });
      await tx.kitchenTicket.updateMany({
        where: { orderId, outletId, isActive: true },
        data: { status: "preparing" },
      });
    }

    await tx.auditLog.create({
      data: {
        merchantId: user.merchant_id,
        actorId: staffId,
        module: "orders",
        action: "order_status_changed",
        entityId: orderId,
        metadata: { from: order.status, to: nextStatus },
      },
    });
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");

  emitOrderStatusFromFull(outletId, full);
  await invalidateOrdersActiveCache(app, outletId);
  await invalidateKitchenQueueCache(app, outletId);

  if (nextStatus === "sent_to_kitchen") {
    for (const payload of buildKotPayloadsForOrderDetail(full)) {
      emitKotFiredPayload(outletId, payload);
    }
  }

  if (nextStatus === "completed") {
    try {
      // Added Sprint 10
      await applyBOMDeductions(app, outletId, user.merchant_id, orderId, staffId);
      // Added Sprint 20 loyalty hook
      await awardLoyaltyPoints(app, { orderId, merchantId: user.merchant_id, actorId: staffId });
    } catch (e) {
      app.log.warn({ err: e, orderId }, "applyBOMDeductions after status patch failed");
    }
    void notifyOwnerDashboardOrderComplete(app, user.merchant_id, outletId);
  }

  return serializeOrderDetail(full);
}

export async function linkOrderCustomer(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
  customerId: string,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const [order, customer] = await Promise.all([
    app.prisma.order.findFirst({
      where: { id: orderId, outletId, isActive: true },
      include: { outlet: { include: { preferences: true } } },
    }),
    app.prisma.customer.findFirst({
      where: { id: customerId, merchantId: user.merchant_id, isActive: true },
      select: { id: true },
    }),
  ]);
  if (!order) throw new NotFoundError("Order not found");
  if (!customer) throw new ValidationError("Customer not found");

  await app.prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: { customerId },
    });
    await tx.customer.update({
      where: { id: customerId },
      data: { lastSeenAt: new Date() },
    });
  });

  if (order.status === "completed" && order.outlet.preferences?.loyaltyEnabled) {
    await awardLoyaltyPoints(app, { orderId, merchantId: user.merchant_id, actorId: staffId });
  }

  await invalidateInvoiceCache(app, orderId);


  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "orders",
    action: "order_customer_linked",
    entityId: orderId,
    metadata: { customerId },
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");
  return serializeOrderDetail(full);
}

export async function unlinkOrderCustomer(
  app: FastifyInstance,
  user: JwtUser,
  orderId: string,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const order = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    select: { id: true, customerId: true },
  });
  if (!order) throw new NotFoundError("Order not found");

  await app.prisma.order.update({
    where: { id: orderId },
    data: { customerId: null },
  });

  await invalidateInvoiceCache(app, orderId);


  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "orders",
    action: "order_customer_unlinked",
    entityId: orderId,
    metadata: { previousCustomerId: order.customerId },
  });

  const full = await app.prisma.order.findFirst({
    where: { id: orderId, outletId },
    include: orderDetailInclude,
  });
  if (!full) throw new NotFoundError("Order not found");
  return serializeOrderDetail(full);
}
