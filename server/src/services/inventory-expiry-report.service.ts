import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";

const MS_PER_DAY = 86_400_000;

export async function getInventoryExpiryReport(app: FastifyInstance, outletId: string) {
  const now = new Date();
  const horizon = new Date(now.getTime() + 30 * MS_PER_DAY);

  const batches = await app.prisma.inventoryBatch.findMany({
    where: {
      outletId,
      isActive: true,
      quantityRemaining: { gt: 0 },
      expiryDate: { not: null, lte: horizon, gte: now },
    },
    include: { inventoryItem: true },
    orderBy: { expiryDate: "asc" },
  });

  type Group = {
    inventoryItemId: string;
    itemName: string;
    quantityAtRisk: Prisma.Decimal;
    estimatedCostExposure: Prisma.Decimal;
    batches: Array<{
      batchId: string;
      expiryDate: string;
      quantityRemaining: number;
      unitCost: number;
      lineExposure: number;
    }>;
  };

  const map = new Map<string, Group>();

  for (const b of batches) {
    if (!b.expiryDate) continue;
    const qty = b.quantityRemaining;
    const exposure = qty.mul(b.unitCost);
    let g = map.get(b.inventoryItemId);
    if (!g) {
      g = {
        inventoryItemId: b.inventoryItemId,
        itemName: b.inventoryItem.name,
        quantityAtRisk: new Prisma.Decimal(0),
        estimatedCostExposure: new Prisma.Decimal(0),
        batches: [],
      };
      map.set(b.inventoryItemId, g);
    }
    g.quantityAtRisk = g.quantityAtRisk.add(qty);
    g.estimatedCostExposure = g.estimatedCostExposure.add(exposure);
    g.batches.push({
      batchId: b.id,
      expiryDate: b.expiryDate.toISOString(),
      quantityRemaining: Number(qty),
      unitCost: Number(b.unitCost),
      lineExposure: Number(exposure),
    });
  }

  return {
    asOf: now.toISOString(),
    horizonDays: 30,
    items: [...map.values()].map((g) => ({
      inventoryItemId: g.inventoryItemId,
      itemName: g.itemName,
      quantityAtRisk: Number(g.quantityAtRisk),
      estimatedCostExposure: Number(g.estimatedCostExposure),
      batches: g.batches,
    })),
  };
}
