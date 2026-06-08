import type { Prisma } from "@prisma/client";
import type { PaymentMethod } from "@prisma/client";
import type { FastifyInstance } from "fastify";
/** Mirrors `ShiftSummaryStored` in `@pos/shared` (persisted on `Shift.summary`). */
type ShiftSummaryStored = {
  cash_orders: number;
  card_orders: number;
  upi_orders: number;
  wallet_orders: number;
  sales_total: number;
  discount_total: number;
  tax_total: number;
  order_count: number;
  cash_variance: number;
  notes?: string | null;
};
import { csvRow, reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { round2 } from "./report-money.js";
import { paymentNetCreditTowardOrderPaise } from "../billingService.js";
import { fromPaise } from "../../utils/money";

const SETTLED = ["paid", "completed"] as const;

type ShiftAgg = {
  totalOrders: number;
  totalSales: number;
  totalDiscount: number;
  totalTax: number;
  totalTips: number;
  cash: number;
  card: number;
  upi: number;
  other: number;
};

function emptyAgg(): ShiftAgg {
  return {
    totalOrders: 0,
    totalSales: 0,
    totalDiscount: 0,
    totalTax: 0,
    totalTips: 0,
    cash: 0,
    card: 0,
    upi: 0,
    other: 0,
  };
}

async function aggregateShifts(
  app: FastifyInstance,
  shiftIds: string[],
): Promise<Map<string, ShiftAgg>> {
  const map = new Map<string, ShiftAgg>();
  if (shiftIds.length === 0) return map;
  for (const id of shiftIds) map.set(id, emptyAgg());

  const orders = await app.prisma.order.findMany({
    where: {
      shiftId: { in: shiftIds },
      isActive: true,
      status: { not: "cancelled" },
    },
    include: {
      payments: {
        where: { isActive: true, status: { in: [...SETTLED] } },
        include: { refunds: { where: { isActive: true } } },
      },
    },
  });

  for (const o of orders) {
    if (!o.shiftId) continue;
    const a = map.get(o.shiftId);
    if (!a) continue;
    a.totalOrders += 1;
    a.totalSales += Number(o.grandTotal);
    a.totalDiscount += Number(o.discountTotal);
    a.totalTax += Number(o.taxTotal);
    for (const p of o.payments) {
      if (p.isTip) {
        a.totalTips += Number(p.amount);
        continue;
      }
      const net = fromPaise(
        paymentNetCreditTowardOrderPaise({
          method: p.method,
          amount: p.amount,
          changeReturned: p.changeReturned,
          refunds: p.refunds,
        }),
      );
      const m = p.method as PaymentMethod;
      if (m === "cash") a.cash += net;
      else if (m === "card") a.card += net;
      else if (m === "upi") a.upi += net;
      else a.other += net;
    }
  }

  for (const a of map.values()) {
    a.totalSales = round2(a.totalSales);
    a.totalDiscount = round2(a.totalDiscount);
    a.totalTax = round2(a.totalTax);
    a.totalTips = round2(a.totalTips);
    a.cash = round2(a.cash);
    a.card = round2(a.card);
    a.upi = round2(a.upi);
    a.other = round2(a.other);
  }
  return map;
}

function readSummary(s: Prisma.JsonValue | null): ShiftSummaryStored | null {
  if (!s || typeof s !== "object") return null;
  return s as ShiftSummaryStored;
}

export async function listShiftReport(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
  filters: { registerId?: string; staffId?: string },
  page: number,
  pageSize: number,
) {
  const where: Prisma.ShiftWhereInput = {
    outletId,
    isActive: true,
    openedAt: { lte: bounds.endUtc },
    OR: [{ closedAt: null }, { closedAt: { gte: bounds.startUtc } }],
  };
  if (filters.registerId) where.registerId = filters.registerId;
  if (filters.staffId) where.staffId = filters.staffId;

  const skip = (page - 1) * pageSize;
  const [total, shifts] = await app.prisma.$transaction([
    app.prisma.shift.count({ where }),
    app.prisma.shift.findMany({
      where,
      orderBy: { openedAt: "desc" },
      skip,
      take: pageSize,
      include: {
        register: { select: { name: true } },
        staff: { select: { fullName: true } },
      },
    }),
  ]);

  const aggs = await aggregateShifts(
    app,
    shifts.map((s) => s.id),
  );

  const items = shifts.map((s) => {
    const summary = readSummary(s.summary);
    const a = aggs.get(s.id) ?? emptyAgg();
    const ended = s.closedAt ?? new Date();
    const durationMin =
      s.status === "closed" || s.closedAt
        ? Math.max(0, Math.round((ended.getTime() - s.openedAt.getTime()) / 60000))
        : Math.max(0, Math.round((Date.now() - s.openedAt.getTime()) / 60000));

    const totalOrders = summary?.order_count ?? a.totalOrders;
    const totalSales = summary?.sales_total ?? a.totalSales;
    const totalDiscount = summary?.discount_total ?? a.totalDiscount;
    const totalTax = summary?.tax_total ?? a.totalTax;

    return {
      shiftId: s.id,
      registerName: s.register.name,
      staffName: s.staff.fullName,
      startedAt: s.openedAt.toISOString(),
      endedAt: s.closedAt?.toISOString() ?? null,
      duration: durationMin,
      openingFloat: round2(Number(s.openingCash)),
      closingFloat: s.closingCash != null ? round2(Number(s.closingCash)) : null,
      cashVariance: summary ? round2(summary.cash_variance) : null,
      totalOrders,
      totalSales: round2(totalSales),
      totalCash: a.cash,
      totalCard: a.card,
      totalUPI: a.upi,
      totalOtherModes: a.other,
      totalDiscount: round2(totalDiscount),
      totalTax: round2(totalTax),
      totalTips: a.totalTips,
    };
  });

  return { page, pageSize, total, items };
}

export async function* iterateShiftReportCsv(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
  filters: { registerId?: string; staffId?: string },
): AsyncGenerator<string, void, unknown> {
  const headers = [
    "Shift ID",
    "Register",
    "Staff",
    "Start",
    "End",
    "Duration (min)",
    "Opening Float",
    "Closing Float",
    "Cash Variance",
    "Total Sales",
    "Total Orders",
    "Cash",
    "Card",
    "UPI",
    "Other",
    "Discount",
    "Tax",
    "Tips",
  ];
  yield csvRow(headers);

  const where: Prisma.ShiftWhereInput = {
    outletId,
    isActive: true,
    openedAt: { lte: bounds.endUtc },
    OR: [{ closedAt: null }, { closedAt: { gte: bounds.startUtc } }],
  };
  if (filters.registerId) where.registerId = filters.registerId;
  if (filters.staffId) where.staffId = filters.staffId;

  const take = 100;
  let skip = 0;
  for (;;) {
    const shifts = await app.prisma.shift.findMany({
      where,
      orderBy: { openedAt: "desc" },
      skip,
      take,
      include: {
        register: { select: { name: true } },
        staff: { select: { fullName: true } },
      },
    });
    if (shifts.length === 0) break;
    const aggs = await aggregateShifts(
      app,
      shifts.map((s) => s.id),
    );
    for (const s of shifts) {
      const summary = readSummary(s.summary);
      const a = aggs.get(s.id) ?? emptyAgg();
      const ended = s.closedAt ?? new Date();
      const durationMin =
        s.status === "closed" || s.closedAt
          ? Math.max(0, Math.round((ended.getTime() - s.openedAt.getTime()) / 60000))
          : Math.max(0, Math.round((Date.now() - s.openedAt.getTime()) / 60000));
      const totalOrders = summary?.order_count ?? a.totalOrders;
      const totalSales = summary?.sales_total ?? a.totalSales;
      const totalDiscount = summary?.discount_total ?? a.totalDiscount;
      const totalTax = summary?.tax_total ?? a.totalTax;
      yield csvRow([
        s.id,
        s.register.name,
        s.staff.fullName,
        s.openedAt.toISOString(),
        s.closedAt?.toISOString() ?? "",
        durationMin,
        round2(Number(s.openingCash)),
        s.closingCash != null ? round2(Number(s.closingCash)) : "",
        summary ? round2(summary.cash_variance) : "",
        round2(totalSales),
        totalOrders,
        a.cash,
        a.card,
        a.upi,
        a.other,
        round2(totalDiscount),
        round2(totalTax),
        a.totalTips,
      ]);
    }
    skip += take;
  }
}

export function shiftReportPageToCsv(items: Awaited<ReturnType<typeof listShiftReport>>["items"]): string {
  const headers = [
    "Shift ID",
    "Register",
    "Staff",
    "Start",
    "End",
    "Duration (min)",
    "Opening Float",
    "Closing Float",
    "Cash Variance",
    "Total Sales",
    "Total Orders",
    "Cash",
    "Card",
    "UPI",
    "Other",
    "Discount",
    "Tax",
    "Tips",
  ];
  const rows = items.map((r) => [
    r.shiftId,
    r.registerName,
    r.staffName,
    r.startedAt,
    r.endedAt ?? "",
    r.duration,
    r.openingFloat,
    r.closingFloat ?? "",
    r.cashVariance ?? "",
    r.totalSales,
    r.totalOrders,
    r.totalCash,
    r.totalCard,
    r.totalUPI,
    r.totalOtherModes,
    r.totalDiscount,
    r.totalTax,
    r.totalTips,
  ]);
  return reportToCsv(headers, rows);
}
