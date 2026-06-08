import type { FastifyInstance } from "fastify";

export async function getInventoryAlerts(app: FastifyInstance, outletId: string) {
  const now = new Date();
  const items = await app.prisma.inventoryItem.findMany({
    where: { outletId, isActive: true },
  });

  const lowStockAlerts = items
    .filter((i) => i.currentStock.lte(i.reorderLevel))
    .map((i) => ({
      inventoryItemId: i.id,
      name: i.name,
      currentStock: Number(i.currentStock),
      reorderThreshold: Number(i.reorderLevel),
    }));

  const expiryRows = await app.prisma.inventoryBatch.findMany({
    where: {
      outletId,
      isActive: true,
      quantityRemaining: { gt: 0 },
      expiryDate: { not: null },
    },
    include: { inventoryItem: true },
    orderBy: { expiryDate: "asc" },
  });

  const expiryAlerts = expiryRows
    .filter((b) => {
      if (!b.expiryDate || !b.inventoryItem.trackExpiry) return false;
      const days = b.inventoryItem.expiryAlertDays;
      return b.expiryDate.getTime() - now.getTime() <= days * 86_400_000;
    })
    .map((b) => ({
      inventoryItemId: b.inventoryItemId,
      name: b.inventoryItem.name,
      batchId: b.id,
      expiryDate: b.expiryDate!.toISOString(),
      quantityRemaining: Number(b.quantityRemaining),
    }));

  return { lowStockAlerts, expiryAlerts };
}
