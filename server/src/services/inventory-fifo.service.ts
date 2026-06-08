import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { NotFoundError } from "../utils/errors.js";

/** Recompute `InventoryItem.currentStock` as the sum of active batch `quantityRemaining` (can be negative on shortfall). */
export async function syncItemStockFromBatches(
  tx: Prisma.TransactionClient,
  inventoryItemId: string,
): Promise<void> {
  const agg = await tx.inventoryBatch.aggregate({
    where: { inventoryItemId, isActive: true },
    _sum: { quantityRemaining: true },
  });
  const sum = agg._sum.quantityRemaining ?? new Prisma.Decimal(0);
  await tx.inventoryItem.update({
    where: { id: inventoryItemId },
    data: { currentStock: sum },
  });
}

/**
 * If there are no batches but `currentStock` > 0 (legacy data), create one opening batch so FIFO can run.
 */
async function ensureOpeningBatchFromLegacyStock(
  tx: Prisma.TransactionClient,
  outletId: string,
  inventoryItemId: string,
): Promise<void> {
  const n = await tx.inventoryBatch.count({ where: { inventoryItemId, isActive: true } });
  if (n > 0) return;
  const item = await tx.inventoryItem.findFirst({
    where: { id: inventoryItemId, outletId, isActive: true },
  });
  if (!item || item.currentStock.lte(0)) return;
  await tx.inventoryBatch.create({
    data: {
      outletId,
      inventoryItemId,
      quantityReceived: item.currentStock,
      quantityRemaining: item.currentStock,
      unitCost: new Prisma.Decimal(0),
      receivedAt: new Date(0),
    },
  });
}

export type DeductStockFifoParams = {
  outletId: string;
  inventoryItemId: string;
  /** Positive magnitude to remove from stock. */
  quantity: Prisma.Decimal;
  movementType: string;
  referenceType: string;
  referenceId: string;
  staffId: string | null;
  notes: string | null;
};

/**
 * FIFO batch deduction + movement rows. Negative `StockMovement.quantity` means stock out.
 * Shortfall: after batches exhausted, applies remainder as negative `quantityRemaining` on the **most recent** batch (by `receivedAt`).
 */
export async function deductStockFIFO(
  app: FastifyInstance,
  tx: Prisma.TransactionClient,
  p: DeductStockFifoParams,
): Promise<{ shortfall: Prisma.Decimal }> {
  void app;
  let remaining = new Prisma.Decimal(p.quantity.toString());

  const item = await tx.inventoryItem.findFirst({
    where: { id: p.inventoryItemId, outletId: p.outletId, isActive: true },
  });
  if (!item) throw new NotFoundError("Inventory item not found");

  await ensureOpeningBatchFromLegacyStock(tx, p.outletId, p.inventoryItemId);

  const batches = await tx.inventoryBatch.findMany({
    where: {
      outletId: p.outletId,
      inventoryItemId: p.inventoryItemId,
      isActive: true,
      quantityRemaining: { gt: 0 },
    },
    orderBy: { receivedAt: "asc" },
  });

  for (const b of batches) {
    if (remaining.lte(0)) break;
    const take = b.quantityRemaining.lt(remaining) ? b.quantityRemaining : remaining;
    const newRem = b.quantityRemaining.sub(take);
    await tx.inventoryBatch.update({
      where: { id: b.id },
      data: { quantityRemaining: newRem },
    });
    await tx.stockMovement.create({
      data: {
        outletId: p.outletId,
        inventoryItemId: p.inventoryItemId,
        inventoryBatchId: b.id,
        movementType: p.movementType,
        quantity: take.neg(),
        reason: p.notes,
        referenceType: p.referenceType,
        referenceId: p.referenceId,
        staffId: p.staffId,
      },
    });
    remaining = remaining.sub(take);
  }

  if (remaining.gt(0)) {
    const shortfallAmt = remaining;
    const latest = await tx.inventoryBatch.findFirst({
      where: { outletId: p.outletId, inventoryItemId: p.inventoryItemId, isActive: true },
      orderBy: { receivedAt: "desc" },
    });
    if (latest) {
      await tx.inventoryBatch.update({
        where: { id: latest.id },
        data: { quantityRemaining: latest.quantityRemaining.sub(remaining) },
      });
      await tx.stockMovement.create({
        data: {
          outletId: p.outletId,
          inventoryItemId: p.inventoryItemId,
          inventoryBatchId: latest.id,
          movementType: p.movementType,
          quantity: remaining.neg(),
          reason: p.notes,
          referenceType: p.referenceType,
          referenceId: p.referenceId,
          staffId: p.staffId,
          metadata: { shortfall: true } as object,
        },
      });
    } else {
      await tx.stockMovement.create({
        data: {
          outletId: p.outletId,
          inventoryItemId: p.inventoryItemId,
          movementType: p.movementType,
          quantity: remaining.neg(),
          reason: p.notes,
          referenceType: p.referenceType,
          referenceId: p.referenceId,
          staffId: p.staffId,
          metadata: { shortfall: true, no_batches: true } as object,
        },
      });
      await tx.inventoryItem.update({
        where: { id: p.inventoryItemId },
        data: { currentStock: item.currentStock.sub(remaining) },
      });
    }
    if (latest) await syncItemStockFromBatches(tx, p.inventoryItemId);
    return { shortfall: shortfallAmt };
  }

  await syncItemStockFromBatches(tx, p.inventoryItemId);
  return { shortfall: new Prisma.Decimal(0) };
}
