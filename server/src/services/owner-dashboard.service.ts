import type { FastifyInstance } from "fastify";
import {
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  PaymentMethod as PM,
  PaymentStatus as PS,
  Prisma,
} from "@prisma/client";
import { addDays, subDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { formatAuditEventDescription } from "../utils/activityFormatter.js";
import {
  utcBoundsForLocalCalendarDay,
  utcBoundsForMonthToDate,
  utcBoundsForPreviousLocalMonth,
  utcBoundsForYesterdayInTimezone,
} from "../utils/outletTimezone.js";

const TERMINAL_ORDER_STATUSES: OrderStatus[] = ["completed", "cancelled"];
const SETTLED_PAYMENT: PaymentStatus[] = [PS.paid, PS.completed];

const PAYMENT_MODE_KEYS: PaymentMethod[] = [
  PM.cash,
  PM.card,
  PM.upi,
  PM.wallet,
  PM.bnpl,
  PM.voucher,
  PM.custom,
];

function emptyPaymentBreakdown(): Record<string, number> {
  const o: Record<string, number> = {};
  for (const m of PAYMENT_MODE_KEYS) o[m] = 0;
  return o;
}

function netCollected(p: { amount: Prisma.Decimal; changeReturned: Prisma.Decimal }): number {
  return Number(p.amount) - Number(p.changeReturned);
}

async function loadMerchantOutlets(app: FastifyInstance, merchantId: string) {
  return app.prisma.outlet.findMany({
    where: { merchantId, isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      city: true,
      timezone: true,
      currency: true,
      createdAt: true,
    },
  });
}

async function primaryOutletTimezone(app: FastifyInstance, merchantId: string): Promise<string> {
  const first = await app.prisma.outlet.findFirst({
    where: { merchantId, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { timezone: true },
  });
  return first?.timezone ?? "UTC";
}

async function cacheGetJson<T>(app: FastifyInstance, key: string): Promise<T | null> {
  const raw = await app.redis.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function cacheSetJson(app: FastifyInstance, key: string, value: unknown, ttlSec: number): Promise<void> {
  await app.redis.set(key, JSON.stringify(value), "EX", ttlSec);
}

async function countLowStockItems(app: FastifyInstance, outletIds: string[]): Promise<number> {
  if (outletIds.length === 0) return 0;
  const items = await app.prisma.inventoryItem.findMany({
    where: {
      outletId: { in: outletIds },
      isActive: true,
      reorderLevel: { gt: 0 },
    },
    select: { currentStock: true, reorderLevel: true },
  });
  return items.filter((i) => Number(i.currentStock) <= Number(i.reorderLevel)).length;
}

/** Exported for morning briefing job. */
export async function activeInventoryAlertCountForOutlets(
  app: FastifyInstance,
  outletIds: string[],
): Promise<number> {
  const low = await countLowStockItems(app, outletIds);
  const now = new Date();
  let expiryAlerts = 0;
  const batches = await app.prisma.inventoryBatch.findMany({
    where: {
      outletId: { in: outletIds },
      isActive: true,
      quantityRemaining: { gt: 0 },
      expiryDate: { not: null },
      inventoryItem: { trackExpiry: true, isActive: true },
    },
    include: { inventoryItem: true },
  });
  for (const b of batches) {
    if (!b.expiryDate) continue;
    const exp = b.expiryDate.getTime();
    if (exp < now.getTime()) {
      expiryAlerts += 1;
      continue;
    }
    const daysUntil = (exp - now.getTime()) / 86_400_000;
    if (daysUntil >= 0 && daysUntil <= b.inventoryItem.expiryAlertDays) expiryAlerts += 1;
  }
  return low + expiryAlerts;
}

export async function getOwnerDashboardOverview(app: FastifyInstance, merchantId: string) {
  const outlets = await loadMerchantOutlets(app, merchantId);
  const outletIds = outlets.map((o) => o.id);

  let totalSalesToday = 0;
  let totalBillsToday = 0;
  let totalTipsToday = 0;
  const byOutlet: {
    outletId: string;
    outletName: string;
    city: string | null;
    salesToday: number;
    billsToday: number;
    isOpen: boolean;
  }[] = [];

  const paymentSummary = emptyPaymentBreakdown();
  let totalCollected = 0;

  for (const o of outlets) {
    const { start, end } = utcBoundsForLocalCalendarDay(o.timezone);

    const orderAgg = await app.prisma.order.aggregate({
      where: {
        outletId: o.id,
        status: "completed",
        isActive: true,
        createdAt: { gte: start, lte: end },
      },
      _sum: { grandTotal: true },
      _count: true,
    });

    const salesToday = Number(orderAgg._sum.grandTotal ?? 0);
    const billsToday = orderAgg._count;
    totalSalesToday += salesToday;
    totalBillsToday += billsToday;

    const tipsAgg = await app.prisma.payment.aggregate({
      where: {
        isTip: true,
        status: { in: SETTLED_PAYMENT },
        paidAt: { gte: start, lte: end },
        order: { outletId: o.id },
      },
      _sum: { amount: true },
    });
    totalTipsToday += Number(tipsAgg._sum.amount ?? 0);

    const pays = await app.prisma.payment.findMany({
      where: {
        isTip: false,
        status: { in: SETTLED_PAYMENT },
        paidAt: { gte: start, lte: end },
        order: { outletId: o.id },
      },
      select: { method: true, amount: true, changeReturned: true },
    });
    for (const p of pays) {
      const net = netCollected(p);
      paymentSummary[p.method] = (paymentSummary[p.method] ?? 0) + net;
      totalCollected += net;
    }

    const openShifts = await app.prisma.shift.count({
      where: { outletId: o.id, status: "open", isActive: true },
    });

    byOutlet.push({
      outletId: o.id,
      outletName: o.name,
      city: o.city ?? null,
      salesToday,
      billsToday,
      isOpen: openShifts > 0,
    });
  }

  const primaryTz = await primaryOutletTimezone(app, merchantId);
  const { start: custStart, end: custEnd } = utcBoundsForLocalCalendarDay(primaryTz);
  const newCustomersToday = await app.prisma.customer.count({
    where: {
      merchantId,
      isActive: true,
      createdAt: { gte: custStart, lte: custEnd },
    },
  });

  const activeAlerts = await activeInventoryAlertCountForOutlets(app, outletIds);

  return {
    today: {
      totalSalesToday,
      totalBillsToday,
      newCustomersToday,
      totalTipsToday,
      byOutlet,
    },
    paymentSummary: {
      ...paymentSummary,
      totalCollected,
    },
    todayBookings: 0,
    activeAlerts,
  };
}

type SummaryPeriod = "today" | "yesterday" | "this_month" | "last_month";

function periodBounds(
  period: SummaryPeriod,
  primaryTz: string,
  now: Date,
): { current: { start: Date; end: Date }; previous: { start: Date; end: Date } } {
  if (period === "today") {
    const current = utcBoundsForLocalCalendarDay(primaryTz, now);
    const previous = utcBoundsForYesterdayInTimezone(primaryTz, now);
    return { current, previous };
  }
  if (period === "yesterday") {
    const y = subDays(now, 1);
    const current = utcBoundsForLocalCalendarDay(primaryTz, y);
    const prevDay = subDays(now, 2);
    const previous = utcBoundsForLocalCalendarDay(primaryTz, prevDay);
    return { current, previous };
  }
  if (period === "this_month") {
    const current = utcBoundsForMonthToDate(primaryTz, now);
    const previous = utcBoundsForPreviousLocalMonth(primaryTz, now);
    return { current, previous };
  }
  const current = utcBoundsForPreviousLocalMonth(primaryTz, now);
  const refForPrev = subDays(current.start, 1);
  const previous = utcBoundsForPreviousLocalMonth(primaryTz, refForPrev);
  return { current, previous };
}

async function salesInRange(
  app: FastifyInstance,
  merchantId: string,
  start: Date,
  end: Date,
): Promise<number> {
  const agg = await app.prisma.order.aggregate({
    where: {
      status: "completed",
      isActive: true,
      createdAt: { gte: start, lte: end },
      outlet: { merchantId, isActive: true },
    },
    _sum: { grandTotal: true },
  });
  return Number(agg._sum.grandTotal ?? 0);
}

async function pettySum(app: FastifyInstance, merchantId: string, start: Date, end: Date): Promise<number> {
  const agg = await app.prisma.pettyCash.aggregate({
    where: {
      isActive: true,
      recordedAt: { gte: start, lte: end },
      outlet: { merchantId, isActive: true },
    },
    _sum: { amount: true },
  });
  return Number(agg._sum.amount ?? 0);
}

async function purchaseReceivedSum(
  app: FastifyInstance,
  merchantId: string,
  start: Date,
  end: Date,
): Promise<number> {
  const rows = await app.prisma.inventoryBatch.findMany({
    where: {
      isActive: true,
      purchaseOrderId: { not: null },
      receivedAt: { gte: start, lte: end },
      outlet: { merchantId, isActive: true },
    },
    select: { quantityReceived: true, unitCost: true },
  });
  return rows.reduce((sum, r) => sum + Number(r.quantityReceived) * Number(r.unitCost), 0);
}

async function paymentBreakdownRange(
  app: FastifyInstance,
  merchantId: string,
  start: Date,
  end: Date,
): Promise<Record<string, number>> {
  const breakdown = emptyPaymentBreakdown();
  const pays = await app.prisma.payment.findMany({
    where: {
      isTip: false,
      status: { in: SETTLED_PAYMENT },
      paidAt: { gte: start, lte: end },
      order: { outlet: { merchantId, isActive: true } },
    },
    select: { method: true, amount: true, changeReturned: true },
  });
  for (const p of pays) {
    breakdown[p.method] = (breakdown[p.method] ?? 0) + netCollected(p);
  }
  return breakdown;
}

async function tipsSum(app: FastifyInstance, merchantId: string, start: Date, end: Date): Promise<number> {
  const agg = await app.prisma.payment.aggregate({
    where: {
      isTip: true,
      status: { in: SETTLED_PAYMENT },
      paidAt: { gte: start, lte: end },
      order: { outlet: { merchantId, isActive: true } },
    },
    _sum: { amount: true },
  });
  return Number(agg._sum.amount ?? 0);
}

async function topSellingItemInRange(
  app: FastifyInstance,
  merchantId: string,
  start: Date,
  end: Date,
): Promise<{ name: string; quantity: number } | null> {
  const rows = await app.prisma.orderItem.groupBy({
    by: ["menuItemId"],
    where: {
      isActive: true,
      order: {
        status: "completed",
        isActive: true,
        createdAt: { gte: start, lte: end },
        outlet: { merchantId, isActive: true },
      },
    },
    _sum: { quantity: true },
  });
  if (rows.length === 0) return null;
  rows.sort((a, b) => (b._sum.quantity ?? 0) - (a._sum.quantity ?? 0));
  const top = rows[0]!;
  const item = await app.prisma.menuItem.findFirst({
    where: { id: top.menuItemId },
    select: { name: true },
  });
  return { name: item?.name ?? "Item", quantity: top._sum.quantity ?? 0 };
}

function changePercent(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 10_000) / 100;
}

export async function getOwnerDashboardSummary(
  app: FastifyInstance,
  merchantId: string,
  period: SummaryPeriod,
) {
  const key = `dashboard:summary:${merchantId}:${period}`;
  const cached = await cacheGetJson<unknown>(app, key);
  if (cached) return cached;

  const primaryTz = await primaryOutletTimezone(app, merchantId);
  const now = new Date();
  const { current, previous } = periodBounds(period, primaryTz, now);

  const [salesCur, salesPrev] = await Promise.all([
    salesInRange(app, merchantId, current.start, current.end),
    salesInRange(app, merchantId, previous.start, previous.end),
  ]);
  const [expenseCur, expensePrev] = await Promise.all([
    pettySum(app, merchantId, current.start, current.end),
    pettySum(app, merchantId, previous.start, previous.end),
  ]);
  const [purchaseCur, purchasePrev] = await Promise.all([
    purchaseReceivedSum(app, merchantId, current.start, current.end),
    purchaseReceivedSum(app, merchantId, previous.start, previous.end),
  ]);
  const [payCur, payPrev] = await Promise.all([
    paymentBreakdownRange(app, merchantId, current.start, current.end),
    paymentBreakdownRange(app, merchantId, previous.start, previous.end),
  ]);

  const topCur = await topSellingItemInRange(app, merchantId, current.start, current.end);
  const topPrev = await topSellingItemInRange(app, merchantId, previous.start, previous.end);

  const cmp = (cur: number, prev: number) => ({
    current: cur,
    previous: prev,
    changePercent: changePercent(cur, prev),
  });

  const topSellingComparison = (() => {
    const curQ = topCur?.quantity ?? 0;
    const prevQ = topPrev?.quantity ?? 0;
    return {
      current: curQ,
      previous: prevQ,
      changePercent: changePercent(curQ, prevQ),
      previousTopName: topPrev?.name ?? null,
    };
  })();

  const body = {
    period,
    primaryTimezone: primaryTz,
    sales: cmp(salesCur, salesPrev),
    expense: cmp(expenseCur, expensePrev),
    purchase: cmp(purchaseCur, purchasePrev),
    paymentBreakdown: {
      current: payCur,
      previous: payPrev,
    },
    topSellingItem: {
      name: topCur?.name ?? null,
      quantity: topCur?.quantity ?? 0,
      comparisonToPreviousPeriod: topSellingComparison,
    },
    comparisonToPreviousPeriod: {
      sales: cmp(salesCur, salesPrev),
      expense: cmp(expenseCur, expensePrev),
      purchase: cmp(purchaseCur, purchasePrev),
    },
  };

  await cacheSetJson(app, key, body, 300);
  return body;
}

export async function getOwnerDashboardChart(app: FastifyInstance, merchantId: string) {
  const key = `dashboard:chart:${merchantId}`;
  const cached = await cacheGetJson<unknown>(app, key);
  if (cached) return cached;

  const primaryTz = await primaryOutletTimezone(app, merchantId);
  const outlets = await loadMerchantOutlets(app, merchantId);
  const now = new Date();

  const byDay: {
    date: string;
    totalSales: number;
    byOutlet: { outletId: string; outletName: string; sales: number }[];
  }[] = [];

  for (let i = 29; i >= 0; i -= 1) {
    const ref = addDays(now, -i);
    const ymd = formatInTimeZone(ref, primaryTz, "yyyy-MM-dd");
    const start = fromZonedTime(`${ymd}T00:00:00.000`, primaryTz);
    const end = fromZonedTime(`${ymd}T23:59:59.999`, primaryTz);

    const outletBreakdown: { outletId: string; outletName: string; sales: number }[] = [];
    let totalSales = 0;
    for (const o of outlets) {
      const agg = await app.prisma.order.aggregate({
        where: {
          outletId: o.id,
          status: "completed",
          isActive: true,
          createdAt: { gte: start, lte: end },
        },
        _sum: { grandTotal: true },
      });
      const s = Number(agg._sum.grandTotal ?? 0);
      totalSales += s;
      outletBreakdown.push({ outletId: o.id, outletName: o.name, sales: s });
    }
    byDay.push({ date: ymd, totalSales, byOutlet: outletBreakdown });
  }

  const { start: todayStart, end: todayEnd } = utcBoundsForLocalCalendarDay(primaryTz, now);
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const byHour: { hour: number; totalSales: number }[] = [];
  for (const h of hours) {
    const hourStart = new Date(todayStart.getTime() + h * 3600_000);
    const hourEnd = new Date(Math.min(todayEnd.getTime(), hourStart.getTime() + 3600_000 - 1));
    const sum = await salesInRange(app, merchantId, hourStart, hourEnd);
    byHour.push({ hour: h, totalSales: sum });
  }

  const body = { primaryTimezone: primaryTz, byDay, byHour };
  await cacheSetJson(app, key, body, 600);
  return body;
}

export async function getOwnerDashboardTopProducts(app: FastifyInstance, merchantId: string) {
  const key = `dashboard:top-products:${merchantId}`;
  const cached = await cacheGetJson<unknown>(app, key);
  if (cached) return cached;

  const outlets = await loadMerchantOutlets(app, merchantId);
  type AggRow = {
    key: string;
    menuItemId: string;
    name: string;
    categoryName: string;
    quantity: number;
    revenue: number;
  };
  const map = new Map<string, AggRow>();

  for (const o of outlets) {
    const { start, end } = utcBoundsForLocalCalendarDay(o.timezone);
    const rows = await app.prisma.orderItem.groupBy({
      by: ["menuItemId"],
      where: {
        isActive: true,
        order: {
          outletId: o.id,
          status: "completed",
          isActive: true,
          createdAt: { gte: start, lte: end },
        },
      },
      _sum: { quantity: true, lineTotal: true },
    });

    for (const r of rows) {
      const item = await app.prisma.menuItem.findFirst({
        where: { id: r.menuItemId },
        select: { name: true, category: { select: { name: true } } },
      });
      const name = item?.name ?? "Item";
      const categoryName = item?.category.name ?? "—";
      const mergeKey = `${name}\0${categoryName}`;
      const qty = r._sum.quantity ?? 0;
      const rev = Number(r._sum.lineTotal ?? 0);
      const prev = map.get(mergeKey);
      if (!prev) {
        map.set(mergeKey, {
          key: mergeKey,
          menuItemId: r.menuItemId,
          name,
          categoryName,
          quantity: qty,
          revenue: rev,
        });
      } else {
        prev.quantity += qty;
        prev.revenue += rev;
      }
    }
  }

  const all = [...map.values()].sort((a, b) => b.quantity - a.quantity);
  const topProducts = all.slice(0, 10).map((r) => ({
    menuItemId: r.menuItemId,
    itemName: r.name,
    categoryName: r.categoryName,
    quantitySoldToday: r.quantity,
    revenueToday: r.revenue,
  }));

  const withSales = all.filter((r) => r.quantity > 0);
  const bottom = [...withSales].sort((a, b) => a.quantity - b.quantity).slice(0, 5);
  const bottomProducts = bottom.map((r) => ({
    menuItemId: r.menuItemId,
    itemName: r.name,
    categoryName: r.categoryName,
    quantitySoldToday: r.quantity,
    revenueToday: r.revenue,
  }));

  const body = { topProducts, bottomProducts };
  await cacheSetJson(app, key, body, 300);
  return body;
}

function auditToEventType(module: string): string {
  if (module === "orders" || module === "shifts") return "order";
  if (module === "payments") return "payment";
  if (module === "inventory") return "inventory";
  return "alert";
}

export async function getOwnerDashboardActivity(app: FastifyInstance, merchantId: string) {
  const logs = await app.prisma.auditLog.findMany({
    where: {
      merchantId,
      isActive: true,
      module: { in: ["orders", "payments", "inventory", "shifts", "settings"] },
    },
    orderBy: { createdAt: "desc" },
    take: 40,
  });

  const orderIds = logs.filter((l) => l.module === "orders" && l.entityId).map((l) => l.entityId!);
  const paymentIds = logs.filter((l) => l.module === "payments" && l.entityId).map((l) => l.entityId!);

  const orders = await app.prisma.order.findMany({
    where: { id: { in: orderIds } },
    select: { id: true, outlet: { select: { name: true } } },
  });
  const orderOutlet = new Map(orders.map((o) => [o.id, o.outlet.name]));

  const payments = await app.prisma.payment.findMany({
    where: { id: { in: paymentIds } },
    select: { id: true, order: { select: { outlet: { select: { name: true } } } } },
  });
  const payOutlet = new Map(payments.map((p) => [p.id, p.order.outlet.name]));

  const staffIds = [...new Set(logs.map((l) => l.actorId).filter(Boolean))] as string[];
  const staffRows = await app.prisma.staff.findMany({
    where: { id: { in: staffIds } },
    select: { id: true, fullName: true },
  });
  const staffName = new Map(staffRows.map((s) => [s.id, s.fullName]));

  const enriched = logs.slice(0, 20).map((l) => {
    let outletName: string | null = null;
    if (l.module === "orders" && l.entityId) outletName = orderOutlet.get(l.entityId) ?? null;
    if (l.module === "payments" && l.entityId) outletName = payOutlet.get(l.entityId) ?? null;

    const actorName = l.actorId ? (staffName.get(l.actorId) ?? null) : null;
    const meta =
      l.metadata && typeof l.metadata === "object" && !Array.isArray(l.metadata)
        ? { ...(l.metadata as Record<string, unknown>) }
        : {};
    if (outletName) meta.outletName = outletName;

    const description = formatAuditEventDescription({
      module: l.module,
      action: l.action,
      entityId: l.entityId,
      metadata: meta,
    });

    return {
      timestamp: l.createdAt.toISOString(),
      outletName,
      actorName,
      description,
      eventType: auditToEventType(l.module),
      raw: {
        id: l.id,
        module: l.module,
        action: l.action,
        entityId: l.entityId,
        metadata: l.metadata,
        createdAt: l.createdAt.toISOString(),
      },
    };
  });

  return { activity: enriched };
}

export async function getOwnerDashboardOutletsStatus(app: FastifyInstance, merchantId: string) {
  const key = `dashboard:outlets-status:${merchantId}`;
  const cached = await cacheGetJson<unknown>(app, key);
  if (cached) return cached;

  const outlets = await app.prisma.outlet.findMany({
    where: { merchantId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, city: true, timezone: true },
  });

  const outletIds = outlets.map((o) => o.id);
  const alertCounts = new Map<string, number>();
  for (const o of outlets) {
    const c = await activeInventoryAlertCountForOutlets(app, [o.id]);
    alertCounts.set(o.id, c);
  }

  const rows = await Promise.all(
    outlets.map(async (o) => {
      const openShiftCount = await app.prisma.shift.count({
        where: { outletId: o.id, status: "open", isActive: true },
      });
      const activeOrderCount = await app.prisma.order.count({
        where: {
          outletId: o.id,
          isActive: true,
          status: { notIn: TERMINAL_ORDER_STATUSES },
        },
      });
      const { start, end } = utcBoundsForLocalCalendarDay(o.timezone);
      const salesAgg = await app.prisma.order.aggregate({
        where: {
          outletId: o.id,
          status: "completed",
          isActive: true,
          createdAt: { gte: start, lte: end },
        },
        _sum: { grandTotal: true },
      });
      const salesToday = Number(salesAgg._sum.grandTotal ?? 0);
      const lastOrder = await app.prisma.order.findFirst({
        where: { outletId: o.id, isActive: true },
        orderBy: { updatedAt: "desc" },
        select: { updatedAt: true },
      });
      const lastPay = await app.prisma.payment.findFirst({
        where: { order: { outletId: o.id } },
        orderBy: { updatedAt: "desc" },
        select: { updatedAt: true },
      });
      const lastActivityAt = (() => {
        const t1 = lastOrder?.updatedAt.getTime() ?? 0;
        const t2 = lastPay?.updatedAt.getTime() ?? 0;
        const t = Math.max(t1, t2);
        return t > 0 ? new Date(t).toISOString() : null;
      })();

      return {
        outletId: o.id,
        outletName: o.name,
        city: o.city ?? null,
        isShiftOpen: openShiftCount > 0,
        openShiftCount,
        activeOrderCount,
        salesToday,
        activeAlertCount: alertCounts.get(o.id) ?? 0,
        lastActivityAt,
      };
    }),
  );

  await cacheSetJson(app, key, rows, 60);
  return rows;
}
