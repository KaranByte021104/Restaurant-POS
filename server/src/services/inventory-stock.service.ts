import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { deductStockFIFO, syncItemStockFromBatches } from "./inventory-fifo.service";
import { invalidateInventoryItemsCache } from "./inventory-cache.service";
import { emitInventoryAlertToManagers } from "./inventory-socket.service";

export type StockInInput = {
  inventoryItemId: string;
  quantityReceived: number;
  unitCost: number;
  expiryDate?: Date | null;
  supplierId?: string | null;
  purchaseOrderId?: string | null;
  receivedById: string | null;
  /** When true, caller writes its own audit entry (e.g. PO receive). */
  omitAuditLog?: boolean;
};

type TxClient = Prisma.TransactionClient;

/** Stock-in DB writes only — use inside an existing `prisma.$transaction`. */
export async function recordStockInTx(
  tx: TxClient,
  outletId: string,
  staffId: string | null,
  input: Omit<StockInInput, "omitAuditLog">,
) {
  const qty = new Prisma.Decimal(input.quantityReceived);
  const cost = new Prisma.Decimal(input.unitCost);
  const b = await tx.inventoryBatch.create({
    data: {
      outletId,
      inventoryItemId: input.inventoryItemId,
      quantityReceived: qty,
      quantityRemaining: qty,
      unitCost: cost,
      expiryDate: input.expiryDate ?? null,
      supplierId: input.supplierId ?? null,
      purchaseOrderId: input.purchaseOrderId ?? null,
      receivedById: input.receivedById,
    },
  });
  await tx.stockMovement.create({
    data: {
      outletId,
      inventoryItemId: input.inventoryItemId,
      inventoryBatchId: b.id,
      movementType: "stock_in",
      quantity: qty,
      reason: null,
      referenceType: "inventory_batch",
      referenceId: b.id,
      staffId: input.receivedById ?? staffId,
    },
  });
  await syncItemStockFromBatches(tx, input.inventoryItemId);
  return b;
}

export async function recordStockIn(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  input: StockInInput,
) {
  const qty = new Prisma.Decimal(input.quantityReceived);
  const cost = new Prisma.Decimal(input.unitCost);
  if (qty.lte(0)) throw new ValidationError("quantityReceived must be positive.");

  const before = await app.prisma.inventoryItem.findFirst({
    where: { id: input.inventoryItemId, outletId, isActive: true },
  });
  if (!before) throw new NotFoundError("Inventory item not found");

  const wasLow = before.currentStock.lte(before.reorderLevel);

  const { omitAuditLog, ...rest } = input;
  const batch = await app.prisma.$transaction(async (tx) =>
    recordStockInTx(tx, outletId, staffId, rest),
  );

  await invalidateInventoryItemsCache(app, outletId);
  if (!omitAuditLog) {
    await writeAuditLog(app, {
      merchantId,
      actorId: staffId,
      module: "inventory",
      action: "stock_in",
      entityId: batch.id,
      metadata: { inventoryItemId: input.inventoryItemId, quantityReceived: input.quantityReceived },
    });
  }

  const after = await app.prisma.inventoryItem.findFirstOrThrow({
    where: { id: input.inventoryItemId },
  });
  if (wasLow && after.currentStock.gt(after.reorderLevel)) {
    await emitInventoryAlertToManagers(app, outletId, {
      kind: "restocked",
      inventoryItemId: input.inventoryItemId,
      name: after.name,
      currentStock: Number(after.currentStock),
      reorderThreshold: Number(after.reorderLevel),
    });
  }

  return batch;
}

const STOCK_OUT_TYPES = new Set(["adjustment", "wastage", "transfer"]);

export type StockOutInput = {
  inventoryItemId: string;
  quantity: number;
  movementType: string;
  notes: string;
  warehouseId?: string | null;
  staffId: string | null;
};

export async function recordStockOut(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  input: StockOutInput,
) {
  if (!STOCK_OUT_TYPES.has(input.movementType)) {
    throw new ValidationError("movementType must be adjustment, wastage, or transfer.");
  }
  const qty = new Prisma.Decimal(input.quantity);
  if (qty.lte(0)) throw new ValidationError("quantity must be positive.");

  const before = await app.prisma.inventoryItem.findFirst({
    where: { id: input.inventoryItemId, outletId, isActive: true },
  });
  if (!before) throw new NotFoundError("Inventory item not found");

  await app.prisma.$transaction(async (tx) => {
    await deductStockFIFO(app, tx, {
      outletId,
      inventoryItemId: input.inventoryItemId,
      quantity: qty,
      movementType: input.movementType,
      referenceType: "manual_stock_out",
      referenceId: randomUUID(),
      staffId: input.staffId,
      notes: input.notes,
    });
  });

  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: input.staffId,
    module: "inventory",
    action: "stock_out",
    entityId: input.inventoryItemId,
    metadata: { movementType: input.movementType, quantity: input.quantity },
  });

  const after = await app.prisma.inventoryItem.findFirstOrThrow({
    where: { id: input.inventoryItemId },
  });
  if (after.currentStock.lte(after.reorderLevel)) {
    await emitInventoryAlertToManagers(app, outletId, {
      kind: "low_stock",
      inventoryItemId: input.inventoryItemId,
      name: after.name,
      currentStock: Number(after.currentStock),
      reorderThreshold: Number(after.reorderLevel),
    });
  }

  return { success: true };
}

export type WastageInput = {
  inventoryItemId: string;
  quantity: number;
  reason: string;
  wastedById: string | null;
};

export async function recordWastage(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  input: WastageInput,
) {
  const qty = new Prisma.Decimal(input.quantity);
  if (qty.lte(0)) throw new ValidationError("quantity must be positive.");

  const inv = await app.prisma.inventoryItem.findFirst({
    where: { id: input.inventoryItemId, outletId, isActive: true },
  });
  if (!inv) throw new NotFoundError("Inventory item not found");

  const waste = await app.prisma.$transaction(async (tx) => {
    const w = await tx.wastageRecord.create({
      data: {
        outletId,
        inventoryItemId: input.inventoryItemId,
        quantity: qty,
        reason: input.reason.trim(),
        wastedById: input.wastedById,
      },
    });
    await deductStockFIFO(app, tx, {
      outletId,
      inventoryItemId: input.inventoryItemId,
      quantity: qty,
      movementType: "wastage",
      referenceType: "wastage",
      referenceId: w.id,
      staffId: input.wastedById,
      notes: input.reason.trim(),
    });
    return w;
  });

  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: input.wastedById,
    module: "inventory",
    action: "wastage",
    entityId: waste.id,
    metadata: { inventoryItemId: input.inventoryItemId, quantity: input.quantity },
  });

  const after = await app.prisma.inventoryItem.findFirst({
    where: { id: input.inventoryItemId },
  });
  if (after && after.currentStock.lte(after.reorderLevel)) {
    await emitInventoryAlertToManagers(app, outletId, {
      kind: "low_stock",
      inventoryItemId: input.inventoryItemId,
      name: after.name,
      currentStock: Number(after.currentStock),
      reorderThreshold: Number(after.reorderLevel),
    });
  }

  const movement = await app.prisma.stockMovement.findFirst({
    where: { outletId, referenceType: "wastage", referenceId: waste.id },
    orderBy: { createdAt: "desc" },
    include: { inventoryItem: true, staff: true },
  });

  return { wastage: waste, movement };
}
