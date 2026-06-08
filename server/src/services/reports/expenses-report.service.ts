import type { FastifyInstance } from "fastify";
import { reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { round2 } from "./report-money.js";

function pettyWhere(outletId: string, bounds: ReportDateRangeBounds) {
  return {
    outletId,
    isActive: true,
    recordedAt: { gte: bounds.startUtc, lte: bounds.endUtc },
  };
}

export async function getExpensesReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);
  const where = pettyWhere(outletId, bounds);

  const [rows, byCategoryAgg, byDayRaw, totalAmount, txTotal] = await Promise.all([
    app.prisma.pettyCash.findMany({
      where,
      orderBy: { recordedAt: "desc" },
      take: 50_000,
      include: { payer: { select: { fullName: true } } },
    }),
    app.prisma.pettyCash.groupBy({
      by: ["category"],
      where,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    app.prisma.$queryRaw<{ d: string; total: unknown }[]>`
      SELECT
        to_char(p."recordedAt" AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS d,
        SUM(p."amount") AS total
      FROM "PettyCash" p
      WHERE p."outletId" = ${outletId}
        AND p."isActive" = true
        AND p."recordedAt" >= ${bounds.startUtc}
        AND p."recordedAt" <= ${bounds.endUtc}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    app.prisma.pettyCash.aggregate({
      where,
      _sum: { amount: true },
    }),
    app.prisma.pettyCash.count({ where }),
  ]);

  const grand = Number(totalAmount._sum.amount ?? 0);
  const byCategory = byCategoryAgg
    .map((g) => {
      const catTotal = Number(g._sum.amount ?? 0);
      return {
        category: g.category,
        totalAmount: round2(catTotal),
        transactionCount: g._count._all,
        percentageOfTotal: grand > 0 ? round2((catTotal / grand) * 100) : 0,
      };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const byDay = byDayRaw.map((r) => ({
    date: r.d,
    totalExpenses: round2(Number(r.total ?? 0)),
  }));

  const dayTotals = new Map(byDay.map((d) => [d.date, d.totalExpenses]));
  let highestDay: string | null = null;
  let highestVal = -1;
  for (const [d, v] of dayTotals) {
    if (v > highestVal) {
      highestVal = v;
      highestDay = d;
    }
  }

  const mostUsedCategory = byCategory[0]?.category ?? null;

  const numDays = byDay.length || 1;
  const summary = {
    totalExpenses: round2(grand),
    averagePerDay: round2(grand / numDays),
    highestDay: highestDay && highestVal > 0 ? { date: highestDay, amount: round2(highestVal) } : null,
    mostUsedCategory,
  };

  return {
    byCategory,
    byDay,
    summary,
    transactions: {
      total: txTotal,
      items: rows.map((r) => ({
        id: r.id,
        amount: Number(r.amount),
        category: r.category,
        description: r.description,
        paidBy: r.paidBy,
        paidByName: r.payer.fullName,
        receiptReference: r.receiptReference,
        recordedAt: r.recordedAt.toISOString(),
      })),
    },
  };
}

/** Full export: all transactions in range (not paginated). */
export async function* iterateExpensesFullCsv(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
): AsyncGenerator<string> {
  const where = pettyWhere(outletId, bounds);
  const rows = await app.prisma.pettyCash.findMany({
    where,
    orderBy: { recordedAt: "desc" },
    take: 50_000,
    include: { payer: { select: { fullName: true } } },
  });
  yield reportToCsv(
    ["Date", "Category", "Description", "Amount", "Recorded By", "Reference"],
    rows.map((r) => [
      r.recordedAt.toISOString().slice(0, 10),
      r.category,
      r.description,
      Number(r.amount),
      r.payer.fullName,
      r.receiptReference ?? "",
    ]),
  );
}
