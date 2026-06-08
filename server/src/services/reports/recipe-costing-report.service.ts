import type { FastifyInstance } from "fastify";
import { reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { getRecipeCostingBaseRows } from "../inventory-costing.service";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

export async function getRecipeCostingPeriodReport(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
) {
  const baseRows = await getRecipeCostingBaseRows(app, outletId);

  const salesAgg = await app.prisma.orderItem.groupBy({
    by: ["menuItemId"],
    where: {
      isActive: true,
      order: {
        outletId,
        isActive: true,
        status: { in: [...REPORT_FINAL_ORDER_STATUSES] },
        billedAt: { gte: bounds.startUtc, lte: bounds.endUtc, not: null },
      },
    },
    _sum: {
      quantity: true,
      lineTotal: true,
      discountAmount: true,
    },
  });

  const salesMap = new Map(
    salesAgg.map((g) => {
      const qty = g._sum.quantity ?? 0;
      const gross = Number(g._sum.lineTotal ?? 0);
      const disc = Number(g._sum.discountAmount ?? 0);
      const net = gross - disc;
      return [g.menuItemId, { unitsSoldInPeriod: qty, netRevenue: net }];
    }),
  );

  const items: {
    menuItemId: string;
    name: string;
    category: string | null;
    sellingPrice: number;
    ingredientCostPerUnit: number;
    unitsSoldInPeriod: number;
    totalRevenue: number;
    totalCostInPeriod: number;
    grossProfit: number;
    marginPercent: number | null;
  }[] = [];

  let totalRevenue = 0;
  let totalIngredientCost = 0;

  for (const row of baseRows) {
    const s = salesMap.get(row.menuItemId);
    const unitsSoldInPeriod = s?.unitsSoldInPeriod ?? 0;
    const totalRev = round2(s?.netRevenue ?? 0);
    const totalCost = round2(unitsSoldInPeriod * row.computedCost);
    const gp = round2(totalRev - totalCost);
    const marginPct = totalRev > 0 ? round2((gp / totalRev) * 100) : null;

    items.push({
      menuItemId: row.menuItemId,
      name: row.name,
      category: row.category,
      sellingPrice: row.sellingPrice,
      ingredientCostPerUnit: round2(row.computedCost),
      unitsSoldInPeriod,
      totalRevenue: totalRev,
      totalCostInPeriod: totalCost,
      grossProfit: gp,
      marginPercent: marginPct,
    });

    if (unitsSoldInPeriod > 0) {
      totalRevenue = round2(totalRevenue + totalRev);
      totalIngredientCost = round2(totalIngredientCost + totalCost);
    }
  }

  items.sort((a, b) => (a.marginPercent ?? -1e9) - (b.marginPercent ?? -1e9));

  const grossProfit = round2(totalRevenue - totalIngredientCost);
  const overallMarginPercent =
    totalRevenue > 0 ? round2((grossProfit / totalRevenue) * 100) : null;

  return {
    items,
    summary: {
      totalRevenue,
      totalIngredientCost,
      grossProfit,
      overallMarginPercent,
    },
  };
}

export function* iterateRecipeCostingPeriodCsv(
  data: Awaited<ReturnType<typeof getRecipeCostingPeriodReport>>,
): Generator<string> {
  yield reportToCsv(
    [
      "Item Name",
      "Category",
      "Selling Price",
      "Ingredient Cost Per Unit",
      "Units Sold",
      "Total Revenue",
      "Total Cost",
      "Gross Profit",
      "Margin %",
    ],
    data.items.map((r) => [
      r.name,
      r.category ?? "",
      r.sellingPrice,
      r.ingredientCostPerUnit,
      r.unitsSoldInPeriod,
      r.totalRevenue,
      r.totalCostInPeriod,
      r.grossProfit,
      r.marginPercent ?? "",
    ]),
  );
}
