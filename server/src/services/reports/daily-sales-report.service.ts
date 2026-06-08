import { Prisma, type OrderType } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

type DayModeRow = {
  d: string;
  ot: string;
  cnt: bigint;
  sales: Prisma.Decimal | null;
  disc: Prisma.Decimal | null;
  tax: Prisma.Decimal | null;
  ach: Prisma.Decimal | null;
};

type HourRow = { hr: number; cnt: bigint };

function emptyModeBreakdown(): Record<OrderType, number> {
  return { dine_in: 0, takeaway: 0, delivery: 0 };
}

export async function getDailySalesReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);

  const rows = await app.prisma.$queryRaw<DayModeRow[]>`
    SELECT
      to_char(o."createdAt" AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS d,
      o."orderType"::text AS ot,
      COUNT(*)::bigint AS cnt,
      SUM(o."grandTotal") AS sales,
      SUM(o."discountTotal") AS disc,
      SUM(o."taxTotal") AS tax,
      SUM(o."additionalChargesAmount") AS ach
    FROM "Order" o
    WHERE o."outletId" = ${outletId}
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND o."createdAt" >= ${bounds.startUtc}
      AND o."createdAt" <= ${bounds.endUtc}
    GROUP BY 1, 2
    ORDER BY 1 ASC
  `;

  const byDay = new Map<
    string,
    {
      totalOrders: number;
      totalSales: number;
      totalDiscount: number;
      totalTax: number;
      totalAdditionalCharges: number;
      byServiceMode: Record<OrderType, number>;
    }
  >();

  for (const r of rows) {
    const day = r.d;
    if (!byDay.has(day)) {
      byDay.set(day, {
        totalOrders: 0,
        totalSales: 0,
        totalDiscount: 0,
        totalTax: 0,
        totalAdditionalCharges: 0,
        byServiceMode: emptyModeBreakdown(),
      });
    }
    const agg = byDay.get(day)!;
    const cnt = Number(r.cnt);
    const sales = Number(r.sales ?? 0);
    const disc = Number(r.disc ?? 0);
    const tax = Number(r.tax ?? 0);
    const ach = Number(r.ach ?? 0);
    agg.totalOrders += cnt;
    agg.totalSales += sales;
    agg.totalDiscount += disc;
    agg.totalTax += tax;
    agg.totalAdditionalCharges += ach;
    const ot = r.ot as OrderType;
    if (ot === "dine_in" || ot === "takeaway" || ot === "delivery") {
      agg.byServiceMode[ot] += sales;
    }
  }

  const daily = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({
      date,
      totalOrders: v.totalOrders,
      totalSales: round2(v.totalSales),
      totalDiscount: round2(v.totalDiscount),
      totalTax: round2(v.totalTax),
      totalAdditionalCharges: round2(v.totalAdditionalCharges),
      averageOrderValue: round2(v.totalOrders ? v.totalSales / v.totalOrders : 0),
      byServiceMode: {
        dine_in: round2(v.byServiceMode.dine_in),
        takeaway: round2(v.byServiceMode.takeaway),
        delivery: round2(v.byServiceMode.delivery),
      },
    }));

  let sumOrders = 0;
  let sumSales = 0;
  let sumDisc = 0;
  let sumTax = 0;
  let sumAch = 0;
  let peakDay: string | null = null;
  let peakSales = -1;
  for (const d of daily) {
    sumOrders += d.totalOrders;
    sumSales += d.totalSales;
    sumDisc += d.totalDiscount;
    sumTax += d.totalTax;
    sumAch += d.totalAdditionalCharges;
    if (d.totalSales > peakSales) {
      peakSales = d.totalSales;
      peakDay = d.date;
    }
  }

  const hourRows = await app.prisma.$queryRaw<HourRow[]>`
    SELECT
      EXTRACT(HOUR FROM (o."createdAt" AT TIME ZONE ${tz}))::int AS hr,
      COUNT(*)::bigint AS cnt
    FROM "Order" o
    WHERE o."outletId" = ${outletId}
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND o."createdAt" >= ${bounds.startUtc}
      AND o."createdAt" <= ${bounds.endUtc}
    GROUP BY 1
    ORDER BY 2 DESC
    LIMIT 1
  `;
  const peakHour =
    hourRows.length > 0 && hourRows[0]!.cnt > 0n ? hourRows[0]!.hr : null;

  const outlet = await app.prisma.outlet.findUnique({
    where: { id: outletId },
    select: { merchantId: true },
  });
  const newCustomers = outlet
    ? await app.prisma.customer.count({
        where: {
          merchantId: outlet.merchantId,
          isActive: true,
          createdAt: { gte: bounds.startUtc, lte: bounds.endUtc },
        },
      })
    : 0;

  return {
    daily,
    summary: {
      totalOrders: sumOrders,
      totalSales: round2(sumSales),
      totalDiscount: round2(sumDisc),
      totalTax: round2(sumTax),
      totalAdditionalCharges: round2(sumAch),
      averageOrderValue: round2(sumOrders ? sumSales / sumOrders : 0),
      peakDay,
      peakHour,
      newCustomers,
    },
    meta: {
      csvNote: null as string | null,
    },
  };
}

export function dailySalesReportToCsv(
  data: Awaited<ReturnType<typeof getDailySalesReport>>,
): string {
  const headers = [
    "Date",
    "Total Orders",
    "Total Sales",
    "Discount",
    "Tax",
    "Additional Charges",
    "Average Order Value",
    "Dine-In Sales",
    "Takeaway Sales",
    "Delivery Sales",
  ];
  const rows = data.daily.map((d) => [
    d.date,
    d.totalOrders,
    d.totalSales,
    d.totalDiscount,
    d.totalTax,
    d.totalAdditionalCharges,
    d.averageOrderValue,
    d.byServiceMode.dine_in,
    d.byServiceMode.takeaway,
    d.byServiceMode.delivery,
  ]);
  return reportToCsv(headers, rows);
}

/** Stream-friendly: header then one line per day (same columns as {@link dailySalesReportToCsv}). */
export function* iterateDailySalesCsv(data: Awaited<ReturnType<typeof getDailySalesReport>>) {
  const headers = [
    "Date",
    "Total Orders",
    "Total Sales",
    "Discount",
    "Tax",
    "Additional Charges",
    "Average Order Value",
    "Dine-In Sales",
    "Takeaway Sales",
    "Delivery Sales",
  ];
  yield csvRow(headers);
  for (const d of data.daily) {
    yield csvRow([
      d.date,
      d.totalOrders,
      d.totalSales,
      d.totalDiscount,
      d.totalTax,
      d.totalAdditionalCharges,
      d.averageOrderValue,
      d.byServiceMode.dine_in,
      d.byServiceMode.takeaway,
      d.byServiceMode.delivery,
    ]);
  }
}
