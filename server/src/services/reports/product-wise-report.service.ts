import type { FastifyInstance } from "fastify";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { ValidationError } from "../../utils/errors";
import { round2 } from "./report-money.js";
import { finalizedSalesOrdersWhere } from "./report-orders.js";

export type ProductWiseSort = "quantity" | "revenue" | "avgPrice";

export function parseProductWiseSort(raw: string | undefined): ProductWiseSort {
  if (!raw || raw === "quantity") return "quantity";
  if (raw === "revenue" || raw === "avgPrice") return raw;
  throw new ValidationError("sortBy must be quantity, revenue, or avgPrice");
}

export async function getProductWiseReport(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
  sortBy: ProductWiseSort,
) {
  const orderWhere = finalizedSalesOrdersWhere(outletId, bounds, "billedAt");

  const grouped = await app.prisma.orderItem.groupBy({
    by: ["menuItemId"],
    where: {
      isActive: true,
      order: orderWhere,
    },
    _sum: {
      quantity: true,
      lineTotal: true,
      discountAmount: true,
    },
  });

  const itemIds = grouped.map((g) => g.menuItemId);
  const menuItems = await app.prisma.menuItem.findMany({
    where: { id: { in: itemIds }, outletId },
    select: {
      id: true,
      name: true,
      category: { select: { id: true, name: true, parentId: true } },
    },
  });
  const itemMeta = new Map(menuItems.map((m) => [m.id, m]));

  type ItemRow = {
    menuItemId: string;
    itemName: string;
    categoryName: string;
    quantitySold: number;
    grossRevenue: number;
    discountGiven: number;
    netRevenue: number;
    averageSellingPrice: number;
  };

  const byItem: ItemRow[] = grouped.map((g) => {
    const meta = itemMeta.get(g.menuItemId);
    const qty = g._sum.quantity ?? 0;
    const gross = Number(g._sum.lineTotal ?? 0);
    const disc = Number(g._sum.discountAmount ?? 0);
    const net = gross - disc;
    return {
      menuItemId: g.menuItemId,
      itemName: meta?.name ?? "(removed item)",
      categoryName: meta?.category.name ?? "",
      quantitySold: qty,
      grossRevenue: round2(gross),
      discountGiven: round2(disc),
      netRevenue: round2(net),
      averageSellingPrice: round2(qty ? net / qty : 0),
    };
  });

  const sortFn = (a: ItemRow, b: ItemRow) => {
    if (sortBy === "revenue") return b.netRevenue - a.netRevenue;
    if (sortBy === "avgPrice") return b.averageSellingPrice - a.averageSellingPrice;
    return b.quantitySold - a.quantitySold;
  };
  byItem.sort(sortFn);

  const categories = await app.prisma.menuCategory.findMany({
    where: { outletId, isActive: true },
    select: { id: true, name: true, parentId: true },
  });
  const catById = new Map(categories.map((c) => [c.id, c]));

  function rootCategoryId(catId: string): string {
    let cur = catId;
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      if (seen.has(cur)) break;
      seen.add(cur);
      const c = catById.get(cur);
      if (!c?.parentId) return cur;
      cur = c.parentId;
    }
    return catId;
  }

  const catAgg = new Map<
    string,
    { categoryName: string; quantitySold: number; grossRevenue: number; discountGiven: number }
  >();

  for (const row of byItem) {
    const meta = itemMeta.get(row.menuItemId);
    const leafCatId = meta?.category.id;
    if (!leafCatId) continue;
    const rootId = rootCategoryId(leafCatId);
    const root = catById.get(rootId);
    const name = root?.name ?? row.categoryName;
    if (!catAgg.has(rootId)) {
      catAgg.set(rootId, {
        categoryName: name,
        quantitySold: 0,
        grossRevenue: 0,
        discountGiven: 0,
      });
    }
    const a = catAgg.get(rootId)!;
    a.quantitySold += row.quantitySold;
    a.grossRevenue += row.grossRevenue;
    a.discountGiven += row.discountGiven;
  }

  const byCategory = [...catAgg.values()].map((c) => {
    const net = c.grossRevenue - c.discountGiven;
    return {
      categoryName: c.categoryName,
      quantitySold: c.quantitySold,
      grossRevenue: round2(c.grossRevenue),
      discountGiven: round2(c.discountGiven),
      netRevenue: round2(net),
      averageSellingPrice: round2(c.quantitySold ? net / c.quantitySold : 0),
    };
  });
  byCategory.sort((a, b) => b.netRevenue - a.netRevenue);

  const topItems = byItem.slice(0, 10).map((r) => ({
    menuItemId: r.menuItemId,
    itemName: r.itemName,
    quantitySold: r.quantitySold,
  }));

  const soldSet = new Set(
    grouped.filter((g) => (g._sum.quantity ?? 0) > 0).map((g) => g.menuItemId),
  );
  const slowCandidates = await app.prisma.menuItem.findMany({
    where: {
      outletId,
      isActive: true,
      createdAt: { lte: bounds.startUtc },
    },
    select: { id: true, name: true, category: { select: { name: true } } },
  });
  const slowItems = slowCandidates
    .filter((m) => !soldSet.has(m.id))
    .map((m) => ({
      menuItemId: m.id,
      itemName: m.name,
      categoryName: m.category.name,
    }));

  return {
    byItem,
    byCategory,
    topItems,
    slowItems,
    meta: {
      csvNote: "Category aggregates are available in the JSON response only.",
    },
  };
}

export function productWiseReportToCsv(data: Awaited<ReturnType<typeof getProductWiseReport>>): string {
  const headers = [
    "menuItemId",
    "itemName",
    "categoryName",
    "quantitySold",
    "grossRevenue",
    "discountGiven",
    "netRevenue",
    "averageSellingPrice",
  ];
  const rows = data.byItem.map((r) => [
    r.menuItemId,
    r.itemName,
    r.categoryName,
    r.quantitySold,
    r.grossRevenue,
    r.discountGiven,
    r.netRevenue,
    r.averageSellingPrice,
  ]);
  return reportToCsv(headers, rows);
}

export function* iterateProductWiseCsv(data: Awaited<ReturnType<typeof getProductWiseReport>>) {
  yield csvRow([
    "menuItemId",
    "itemName",
    "categoryName",
    "quantitySold",
    "grossRevenue",
    "discountGiven",
    "netRevenue",
    "averageSellingPrice",
  ]);
  for (const r of data.byItem) {
    yield csvRow([
      r.menuItemId,
      r.itemName,
      r.categoryName,
      r.quantitySold,
      r.grossRevenue,
      r.discountGiven,
      r.netRevenue,
      r.averageSellingPrice,
    ]);
  }
}
