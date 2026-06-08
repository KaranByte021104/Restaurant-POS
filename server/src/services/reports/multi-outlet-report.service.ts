import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { ForbiddenError } from "../../utils/errors";
import { reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

export async function getMultiOutletReport(
  app: FastifyInstance,
  merchantId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);

  const outlets = await app.prisma.outlet.findMany({
    where: { merchantId, isActive: true },
    select: { id: true, name: true, city: true, merchantId: true },
    orderBy: { name: "asc" },
  });

  for (const o of outlets) {
    if (o.merchantId !== merchantId) {
      throw new ForbiddenError("Outlet merchant mismatch");
    }
  }

  if (outlets.length === 0) {
    return {
      byOutlet: [],
      comparison: {
        ranks: [],
        bestPerformingOutlet: null,
        leastPerformingOutlet: null,
      },
      summary: {
        grandTotalSales: 0,
        grandTotalOrders: 0,
        totalOutlets: 0,
        activeOutlets: 0,
      },
      byDay: [],
    };
  }

  const aggRows = await app.prisma.$queryRaw<
    {
      outletId: string;
      cnt: bigint;
      sales: unknown;
      disc: unknown;
      tax: unknown;
    }[]
  >`
    SELECT
      o."outletId",
      COUNT(*)::bigint AS cnt,
      SUM(o."grandTotal") AS sales,
      SUM(o."discountTotal") AS disc,
      SUM(o."taxTotal") AS tax
    FROM "Order" o
    INNER JOIN "Outlet" ou ON ou."id" = o."outletId"
    WHERE ou."merchantId" = ${merchantId}
      AND ou."isActive" = true
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND o."createdAt" >= ${bounds.startUtc}
      AND o."createdAt" <= ${bounds.endUtc}
    GROUP BY o."outletId"
  `;

  const topItems = await app.prisma.$queryRaw<{ outletId: string; name: string; qty: bigint }[]>`
    WITH agg AS (
      SELECT
        o."outletId",
        mi."name" AS item_name,
        SUM(oi."quantity")::bigint AS qty
      FROM "OrderItem" oi
      INNER JOIN "Order" o ON o."id" = oi."orderId"
      INNER JOIN "MenuItem" mi ON mi."id" = oi."menuItemId"
      INNER JOIN "Outlet" ou ON ou."id" = o."outletId"
      WHERE ou."merchantId" = ${merchantId}
        AND ou."isActive" = true
        AND o."isActive" = true
        AND oi."isActive" = true
        AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
        AND o."createdAt" >= ${bounds.startUtc}
        AND o."createdAt" <= ${bounds.endUtc}
      GROUP BY o."outletId", mi."name"
    ),
    ranked AS (
      SELECT
        "outletId",
        item_name,
        qty,
        ROW_NUMBER() OVER (PARTITION BY "outletId" ORDER BY qty DESC) AS rn
      FROM agg
    )
    SELECT "outletId", item_name AS name, qty
    FROM ranked
    WHERE rn = 1
  `;

  const topItemMap = new Map(topItems.map((t) => [t.outletId, { name: t.name, quantity: Number(t.qty) }]));

  const payRows = await app.prisma.$queryRaw<{ outletId: string; method: string; amt: unknown }[]>`
    SELECT
      o."outletId",
      p."method"::text AS method,
      SUM(p."amount") AS amt
    FROM "Payment" p
    INNER JOIN "Order" o ON o."id" = p."orderId"
    INNER JOIN "Outlet" ou ON ou."id" = o."outletId"
    WHERE ou."merchantId" = ${merchantId}
      AND ou."isActive" = true
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND p."isActive" = true
      AND p."isTip" = false
      AND p."status"::text IN ('paid', 'completed')
      AND o."createdAt" >= ${bounds.startUtc}
      AND o."createdAt" <= ${bounds.endUtc}
    GROUP BY o."outletId", p."method"
  `;

  const payMap = new Map<string, Record<string, number>>();
  for (const pr of payRows) {
    const cur = payMap.get(pr.outletId) ?? {};
    cur[pr.method] = round2(Number(pr.amt ?? 0) + (cur[pr.method] ?? 0));
    payMap.set(pr.outletId, cur);
  }

  const aggMap = new Map(aggRows.map((r) => [r.outletId, r]));

  function buildByOutletRow(outlet: (typeof outlets)[0]) {
    const a = aggMap.get(outlet.id);
    const cnt = a ? Number(a.cnt) : 0;
    const sales = a ? Number(a.sales ?? 0) : 0;
    const disc = a ? Number(a.disc ?? 0) : 0;
    const tax = a ? Number(a.tax ?? 0) : 0;
    const top = topItemMap.get(outlet.id);
    return {
      outletId: outlet.id,
      outletName: outlet.name,
      city: outlet.city ?? "",
      totalOrders: cnt,
      totalSales: round2(sales),
      totalDiscount: round2(disc),
      totalTax: round2(tax),
      averageOrderValue: round2(cnt ? sales / cnt : 0),
      topSellingItem: top ?? null,
      paymentModeBreakdown: payMap.get(outlet.id) ?? {},
    };
  }

  const byOutlet = outlets.map(buildByOutletRow);
  const ranks = [...byOutlet]
    .sort((a, b) => b.totalSales - a.totalSales)
    .map((o) => ({ outletId: o.outletId, outletName: o.outletName, totalSales: o.totalSales }));

  const best = ranks[0]?.totalSales ? ranks[0] : null;
  const least = ranks.length ? ranks[ranks.length - 1]! : null;

  const grandTotalSales = round2(byOutlet.reduce((s, o) => s + o.totalSales, 0));
  const grandTotalOrders = byOutlet.reduce((s, o) => s + o.totalOrders, 0);

  const dayOutletRows = await app.prisma.$queryRaw<
    { d: string; outletId: string; sales: unknown }[]
  >`
    SELECT
      to_char(o."createdAt" AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS d,
      o."outletId",
      SUM(o."grandTotal") AS sales
    FROM "Order" o
    INNER JOIN "Outlet" ou ON ou."id" = o."outletId"
    WHERE ou."merchantId" = ${merchantId}
      AND ou."isActive" = true
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND o."createdAt" >= ${bounds.startUtc}
      AND o."createdAt" <= ${bounds.endUtc}
    GROUP BY 1, 2
    ORDER BY 1 ASC
  `;

  const byDayMap = new Map<string, { total: number; byOutlet: Record<string, number> }>();
  for (const r of dayOutletRows) {
    const sales = round2(Number(r.sales ?? 0));
    const cur = byDayMap.get(r.d) ?? { total: 0, byOutlet: {} };
    cur.total = round2(cur.total + sales);
    cur.byOutlet[r.outletId] = sales;
    byDayMap.set(r.d, cur);
  }
  const byDay = [...byDayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, totalSales: v.total, byOutlet: v.byOutlet }));

  return {
    byOutlet,
    comparison: {
      ranks,
      bestPerformingOutlet:
        best ? { name: best.outletName, totalSales: best.totalSales } : null,
      leastPerformingOutlet:
        least && ranks.length > 1 ? { name: least.outletName, totalSales: least.totalSales } : null,
    },
    summary: {
      grandTotalSales,
      grandTotalOrders,
      totalOutlets: outlets.length,
      activeOutlets: byOutlet.filter((o) => o.totalOrders > 0).length,
    },
    byDay,
  };
}

export function* iterateMultiOutletCsv(
  data: Awaited<ReturnType<typeof getMultiOutletReport>>,
): Generator<string> {
  yield reportToCsv(
    [
      "Outlet",
      "City",
      "Total Orders",
      "Total Sales",
      "Total Discount",
      "Total Tax",
      "Avg Order Value",
      "Top Item",
      "Top Item Qty",
    ],
    data.byOutlet.map((o) => [
      o.outletName,
      o.city,
      o.totalOrders,
      o.totalSales,
      o.totalDiscount,
      o.totalTax,
      o.averageOrderValue,
      o.topSellingItem?.name ?? "",
      o.topSellingItem?.quantity ?? "",
    ]),
  );
}
