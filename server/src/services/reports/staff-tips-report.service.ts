import { Prisma } from "@prisma/client";
import { empty as sqlEmpty } from "@prisma/client/runtime/library";
import type { FastifyInstance } from "fastify";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

type TipStaffAgg = {
  staffId: string | null;
  staffName: string | null;
  role: string | null;
  totalTips: Prisma.Decimal | null;
  tipCount: bigint;
  orderCount: bigint;
};

export async function getStaffTipsReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
  staffIdFilter: string | undefined,
) {
  const tz = assertSafeIanaTimeZone(timezone);

  const staffCond =
    staffIdFilter?.trim() ?
      Prisma.sql`AND p."tipAttributedToId" = ${staffIdFilter.trim()}`
    : sqlEmpty;

  const rows = await app.prisma.$queryRaw<TipStaffAgg[]>`
    SELECT
      p."tipAttributedToId" AS "staffId",
      s."fullName" AS "staffName",
      s."role"::text AS role,
      SUM(p."amount") AS "totalTips",
      COUNT(*)::bigint AS "tipCount",
      COUNT(DISTINCT p."orderId")::bigint AS "orderCount"
    FROM "Payment" p
    INNER JOIN "Order" o ON o."id" = p."orderId"
    LEFT JOIN "Staff" s ON s."id" = p."tipAttributedToId"
    WHERE o."outletId" = ${outletId}
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND p."isActive" = true
      AND p."isTip" = true
      AND p."status"::text IN ('paid', 'completed')
      AND (COALESCE(p."recordedAt", p."paidAt", p."createdAt") AT TIME ZONE ${tz})::date
          BETWEEN ${bounds.dateFrom}::date AND ${bounds.dateTo}::date
      ${staffCond}
    GROUP BY p."tipAttributedToId", s."fullName", s."role"
  `;

  let pooledTotal = 0;
  const byStaff: {
    staffId: string;
    staffName: string;
    role: string;
    totalTips: number;
    tipCount: number;
    averageTipPerOrder: number;
  }[] = [];

  for (const r of rows) {
    const tips = Number(r.totalTips ?? 0);
    const tc = Number(r.tipCount);
    const oc = Number(r.orderCount);
    if (r.staffId == null) {
      pooledTotal += tips;
      continue;
    }
    byStaff.push({
      staffId: r.staffId,
      staffName: r.staffName ?? "—",
      role: r.role ?? "",
      totalTips: round2(tips),
      tipCount: tc,
      averageTipPerOrder: round2(oc ? tips / oc : 0),
    });
  }

  byStaff.sort((a, b) => b.totalTips - a.totalTips);

  const attributedTips = round2(byStaff.reduce((s, x) => s + x.totalTips, 0));
  const grandTotalTips = round2(attributedTips + pooledTotal);
  const top = byStaff[0];

  const byDayRows = await app.prisma.$queryRaw<{ d: string; pooled: unknown; attributed: unknown }[]>`
    SELECT
      (COALESCE(p."recordedAt", p."paidAt", p."createdAt") AT TIME ZONE ${tz})::date::text AS d,
      SUM(CASE WHEN p."tipAttributedToId" IS NULL THEN p."amount" ELSE 0 END) AS pooled,
      SUM(CASE WHEN p."tipAttributedToId" IS NOT NULL THEN p."amount" ELSE 0 END) AS attributed
    FROM "Payment" p
    INNER JOIN "Order" o ON o."id" = p."orderId"
    WHERE o."outletId" = ${outletId}
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND p."isActive" = true
      AND p."isTip" = true
      AND p."status"::text IN ('paid', 'completed')
      AND (COALESCE(p."recordedAt", p."paidAt", p."createdAt") AT TIME ZONE ${tz})::date
          BETWEEN ${bounds.dateFrom}::date AND ${bounds.dateTo}::date
      ${staffCond}
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  const byDay = byDayRows.map((x) => ({
    date: x.d,
    pooled: round2(Number(x.pooled ?? 0)),
    attributed: round2(Number(x.attributed ?? 0)),
  }));

  return {
    pooledTotal: round2(pooledTotal),
    byStaff,
    byDay,
    summary: {
      grandTotalTips,
      pooledTips: round2(pooledTotal),
      attributedTips,
      staffWithMostTips:
        top ? { name: top.staffName, amount: top.totalTips } : null,
    },
  };
}

export function* iterateStaffTipsCsv(
  data: Awaited<ReturnType<typeof getStaffTipsReport>>,
): Generator<string> {
  yield reportToCsv(
    ["Staff Name", "Role", "Total Tips", "Tip Count", "Average Tip Per Order"],
    data.byStaff.map((r) => [
      r.staffName,
      r.role,
      r.totalTips,
      r.tipCount,
      r.averageTipPerOrder,
    ]),
  );
  yield csvRow(["Pooled (unattributed)", "", data.pooledTotal, "", ""]);
}
