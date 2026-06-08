import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { deductStockFIFO } from "./inventory-fifo.service";
import { invalidateInventoryItemsCache } from "./inventory-cache.service";
import { writeAuditLog } from "./audit.service";

/**
 * When an order reaches `completed`, deduct recipe ingredients via FIFO.
 * Insufficient stock: logs warning, continues (may go negative). Does not throw.
 * Added Sprint 10
 */
export async function applyBOMDeductions(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  orderId: string,
  staffId: string | null,
): Promise<void> {
  const dup = await app.prisma.auditLog.findFirst({
    where: {
      merchantId,
      module: "inventory",
      action: "order_bom_deductions",
      entityId: orderId,
    },
  });
  if (dup) return;

  const lines = await app.prisma.orderItem.findMany({
    where: { orderId, isActive: true },
    select: { menuItemId: true, quantity: true },
  });

  const warnings: string[] = [];

  try {
    await app.prisma.$transaction(async (tx) => {
      for (const line of lines) {
        const bom = await tx.recipeBomLine.findMany({
          where: { menuItemId: line.menuItemId, isActive: true },
        });
        for (const row of bom) {
          const need = row.quantityPerServing.mul(line.quantity);
          try {
            const { shortfall } = await deductStockFIFO(app, tx, {
              outletId,
              inventoryItemId: row.inventoryItemId,
              quantity: need,
              movementType: "bom_consumption",
              referenceType: "order",
              referenceId: orderId,
              staffId,
              notes: `Order ${orderId} menu line`,
            });
            if (shortfall.gt(0)) {
              warnings.push(`Shortfall ${shortfall.toString()} for item ${row.inventoryItemId} (menu ${line.menuItemId})`);
            }
          } catch (e) {
            warnings.push(`BOM deduct failed for ${row.inventoryItemId}: ${(e as Error).message}`);
          }
        }
      }
    });
  } catch (e) {
    app.log.warn({ err: e, orderId }, "applyBOMDeductions transaction failed");
    return;
  }

  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "order_bom_deductions",
    entityId: orderId,
    metadata: { orderId, warnings },
  });

  if (warnings.length) {
    app.log.warn({ orderId, warnings }, "BOM deduction shortfalls / errors");
  }
}
