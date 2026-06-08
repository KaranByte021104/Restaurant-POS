import type { FastifyInstance } from "fastify";
import { NotFoundError } from "../utils/errors.js";

export async function listBatchesForItem(app: FastifyInstance, outletId: string, itemId: string) {
  const item = await app.prisma.inventoryItem.findFirst({
    where: { id: itemId, outletId, isActive: true },
  });
  if (!item) throw new NotFoundError("Inventory item not found");

  const rows = await app.prisma.inventoryBatch.findMany({
    where: { outletId, inventoryItemId: itemId, isActive: true },
    orderBy: { receivedAt: "asc" },
    include: { supplier: true, purchaseOrder: true },
  });

  return rows.map((b) => ({
    id: b.id,
    quantityReceived: Number(b.quantityReceived),
    quantityRemaining: Number(b.quantityRemaining),
    unitCost: Number(b.unitCost),
    expiryDate: b.expiryDate?.toISOString() ?? null,
    supplierName: b.supplier?.name ?? null,
    purchaseOrderNumber: b.purchaseOrder?.poNumber ?? null,
    receivedAt: b.receivedAt.toISOString(),
  }));
}
