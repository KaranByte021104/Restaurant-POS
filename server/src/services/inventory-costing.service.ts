import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";

export type RecipeCostingBaseRow = {
  menuItemId: string;
  name: string;
  category: string | null;
  sellingPrice: number;
  computedCost: number;
  grossMarginRupee: number;
  grossMarginPercent: number | null;
};

/**
 * Recipe costing uses each ingredient's **most recent batch `unitCost`** as a proxy for current cost.
 * Shared by `GET /inventory/recipe-costing` and reports.
 */
export async function getRecipeCostingBaseRows(
  app: FastifyInstance,
  outletId: string,
): Promise<RecipeCostingBaseRow[]> {
  const menuItems = await app.prisma.menuItem.findMany({
    where: { outletId, isActive: true },
    include: {
      recipeBomLines: { where: { isActive: true }, include: { inventoryItem: true } },
      category: true,
    },
  });

  const rows: RecipeCostingBaseRow[] = [];

  for (const mi of menuItems) {
    if (mi.recipeBomLines.length === 0) continue;
    let cost = new Prisma.Decimal(0);
    for (const line of mi.recipeBomLines) {
      const latest = await app.prisma.inventoryBatch.findFirst({
        where: { inventoryItemId: line.inventoryItemId, isActive: true },
        orderBy: { receivedAt: "desc" },
      });
      const unitCost = latest?.unitCost ?? new Prisma.Decimal(0);
      cost = cost.add(line.quantityPerServing.mul(unitCost));
    }
    const price = Number(mi.basePrice);
    const c = Number(cost);
    const margin = price - c;
    const pct = price > 0 ? (margin / price) * 100 : null;
    rows.push({
      menuItemId: mi.id,
      name: mi.name,
      category: mi.category?.name ?? null,
      sellingPrice: price,
      computedCost: c,
      grossMarginRupee: margin,
      grossMarginPercent: pct,
    });
  }

  rows.sort((a, b) => (a.grossMarginPercent ?? -1e9) - (b.grossMarginPercent ?? -1e9));
  return rows;
}

/** Sprint 13 / docs: same BOM rows as `getRecipeCostingBaseRows`. */
export const getRecipeCostingBase = getRecipeCostingBaseRows;

export async function getRecipeCostingReport(app: FastifyInstance, outletId: string) {
  return getRecipeCostingBaseRows(app, outletId);
}
