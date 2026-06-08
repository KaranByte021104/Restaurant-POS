import { differenceInCalendarDays, format, parseISO, subDays } from "date-fns";
import type { FastifyInstance } from "fastify";
import { LoyaltyTransactionType } from "@prisma/client";
import { reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { parseReportDateRange } from "../../utils/dateRange";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

export async function getCustomersReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const orders = await app.prisma.order.findMany({
    where: {
      outletId,
      isActive: true,
      status: { in: [...REPORT_FINAL_ORDER_STATUSES] },
      customerId: { not: null },
      billedAt: { gte: bounds.startUtc, lte: bounds.endUtc, not: null },
    },
    select: {
      customerId: true,
      grandTotal: true,
      billedAt: true,
    },
  });

  const customerIds = [...new Set(orders.map((o) => o.customerId!))];
  const customers = await app.prisma.customer.findMany({
    where: { id: { in: customerIds }, isActive: true },
    include: {
      loyaltyAccounts: { where: { isActive: true }, take: 1 },
    },
  });
  const custMap = new Map(customers.map((c) => [c.id, c]));

  type Agg = {
    customerId: string;
    orderCount: number;
    totalSpend: number;
    lastOrderDate: Date;
  };
  const aggMap = new Map<string, Agg>();

  for (const o of orders) {
    const cid = o.customerId!;
    const cur = aggMap.get(cid) ?? {
      customerId: cid,
      orderCount: 0,
      totalSpend: 0,
      lastOrderDate: o.billedAt!,
    };
    cur.orderCount += 1;
    cur.totalSpend = round2(cur.totalSpend + Number(o.grandTotal));
    if (o.billedAt && o.billedAt > cur.lastOrderDate) cur.lastOrderDate = o.billedAt;
    aggMap.set(cid, cur);
  }

  const byActivity = [...aggMap.values()]
    .map((a) => {
      const c = custMap.get(a.customerId);
      const tier = c?.loyaltyAccounts[0]?.tier ?? "standard";
      const aov = round2(a.orderCount ? a.totalSpend / a.orderCount : 0);
      return {
        customerId: a.customerId,
        customerName: c?.fullName ?? "—",
        customerMobile: c?.phone ?? "",
        orderCount: a.orderCount,
        totalSpend: a.totalSpend,
        averageOrderValue: aov,
        lastOrderDate: format(a.lastOrderDate, "yyyy-MM-dd"),
        loyaltyTier: tier,
        isNewInPeriod: c ? c.createdAt >= bounds.startUtc && c.createdAt <= bounds.endUtc : false,
      };
    })
    .sort((x, y) => y.totalSpend - x.totalSpend);

  let newCustomers = 0;
  let returningCustomers = 0;
  for (const row of byActivity) {
    if (row.isNewInPeriod) newCustomers += 1;
    else returningCustomers += 1;
  }

  const totalOrders = orders.length;
  const totalCustomers = byActivity.length;
  const averageOrdersPerCustomer =
    totalCustomers > 0 ? round2(totalOrders / totalCustomers) : 0;
  const topSpender = byActivity[0] ?
      { name: byActivity[0].customerName, totalSpend: byActivity[0].totalSpend }
    : null;

  const from = parseISO(`${bounds.dateFrom}T12:00:00`);
  const to = parseISO(`${bounds.dateTo}T12:00:00`);
  const nDays = differenceInCalendarDays(to, from) + 1;
  const prevTo = subDays(from, 1);
  const prevFrom = subDays(prevTo, nDays - 1);
  const prevBounds = parseReportDateRange(
    format(prevFrom, "yyyy-MM-dd"),
    format(prevTo, "yyyy-MM-dd"),
    timezone,
  );

  const prevOrders = await app.prisma.order.findMany({
    where: {
      outletId,
      isActive: true,
      status: { in: [...REPORT_FINAL_ORDER_STATUSES] },
      customerId: { not: null },
      billedAt: { gte: prevBounds.startUtc, lte: prevBounds.endUtc, not: null },
    },
    select: { customerId: true },
  });
  const prevSet = new Set(prevOrders.map((o) => o.customerId!));
  const currSet = new Set(orders.map((o) => o.customerId!));
  let customersFromPreviousPeriod = 0;
  let returnedCount = 0;
  for (const id of prevSet) {
    customersFromPreviousPeriod += 1;
    if (currSet.has(id)) returnedCount += 1;
  }
  const retentionRate =
    customersFromPreviousPeriod > 0 ?
      round2((returnedCount / customersFromPreviousPeriod) * 100)
    : null;

  const [pointsOutstandingAgg, pointsTxnAgg, tierRows] = await Promise.all([
    app.prisma.customer.aggregate({
      where: { id: { in: customerIds }, isActive: true },
      _sum: { loyaltyPoints: true },
    }),
    app.prisma.loyaltyTransaction.groupBy({
      by: ["transactionType"],
      where: {
        isActive: true,
        transactionType: { in: [LoyaltyTransactionType.earned, LoyaltyTransactionType.redeemed] },
        customerId: { in: customerIds },
        createdAt: { gte: bounds.startUtc, lte: bounds.endUtc },
      },
      _sum: { points: true },
    }),
    app.prisma.customer.groupBy({
      by: ["loyaltyTier"],
      where: { id: { in: customerIds }, isActive: true },
      _count: { _all: true },
    }),
  ]);
  const earned = pointsTxnAgg.find((x) => x.transactionType === LoyaltyTransactionType.earned)?._sum.points ?? 0;
  const redeemedAbs = Math.abs(
    pointsTxnAgg.find((x) => x.transactionType === LoyaltyTransactionType.redeemed)?._sum.points ?? 0,
  );
  const tierDistribution = tierRows.reduce<Record<string, number>>((acc, row) => {
    acc[row.loyaltyTier] = row._count._all;
    return acc;
  }, {});

  return {
    byActivity,
    summary: {
      newCustomers,
      returningCustomers,
      totalCustomers,
      averageOrdersPerCustomer,
      topSpender,
      totalLoyaltyPointsOutstanding: pointsOutstandingAgg._sum.loyaltyPoints ?? 0,
      totalPointsEarnedInPeriod: earned,
      totalPointsRedeemedInPeriod: redeemedAbs,
      tierDistribution,
    },
    retention: {
      customersFromPreviousPeriod,
      retentionRate,
    },
  };
}

export function* iterateCustomersReportCsv(
  data: Awaited<ReturnType<typeof getCustomersReport>>,
): Generator<string> {
  yield reportToCsv(
    [
      "Customer Name",
      "Mobile",
      "Order Count",
      "Total Spend",
      "Avg Order Value",
      "Last Order Date",
      "Loyalty Tier",
      "New/Returning",
    ],
    data.byActivity.map((r) => [
      r.customerName,
      r.customerMobile,
      r.orderCount,
      r.totalSpend,
      r.averageOrderValue,
      r.lastOrderDate,
      r.loyaltyTier,
      r.isNewInPeriod ? "New" : "Returning",
    ]),
  );
}
