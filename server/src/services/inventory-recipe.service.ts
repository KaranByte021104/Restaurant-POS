import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { invalidateInventoryItemsCache } from "./inventory-cache.service";

export async function getRecipeBom(app: FastifyInstance, outletId: string, menuItemId: string) {
  const mi = await app.prisma.menuItem.findFirst({
    where: { id: menuItemId, outletId, isActive: true },
  });
  if (!mi) throw new NotFoundError("Menu item not found");

  const lines = await app.prisma.recipeBomLine.findMany({
    where: { menuItemId, isActive: true },
    include: { inventoryItem: true },
  });
  return lines.map((l) => ({
    inventoryItemId: l.inventoryItemId,
    name: l.inventoryItem.name,
    quantityPerServing: Number(l.quantityPerServing),
    unit: l.unit,
  }));
}

export async function replaceRecipeBom(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  menuItemId: string,
  lines: { inventoryItemId: string; quantityPerServing: number; unit: string }[],
) {
  const mi = await app.prisma.menuItem.findFirst({
    where: { id: menuItemId, outletId, isActive: true },
  });
  if (!mi) throw new NotFoundError("Menu item not found");

  for (const l of lines) {
    if (l.quantityPerServing <= 0) throw new ValidationError("quantityPerServing must be positive");
    const inv = await app.prisma.inventoryItem.findFirst({
      where: { id: l.inventoryItemId, outletId, isActive: true },
    });
    if (!inv) throw new NotFoundError(`Inventory item ${l.inventoryItemId} not found`);
  }

  await app.prisma.$transaction(async (tx) => {
    await tx.recipeBomLine.deleteMany({ where: { menuItemId } });
    if (lines.length > 0) {
      await tx.recipeBomLine.createMany({
        data: lines.map((l) => ({
          menuItemId,
          inventoryItemId: l.inventoryItemId,
          quantityPerServing: new Prisma.Decimal(l.quantityPerServing),
          unit: l.unit.trim() || "unit",
        })),
      });
    }
  });

  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "recipe_bom_replaced",
    entityId: menuItemId,
    metadata: { lineCount: lines.length },
  });

  return { menuItemId, lines: lines.length };
}

export async function deleteRecipeBom(app: FastifyInstance, outletId: string, merchantId: string, staffId: string | null, menuItemId: string) {
  const mi = await app.prisma.menuItem.findFirst({
    where: { id: menuItemId, outletId, isActive: true },
  });
  if (!mi) throw new NotFoundError("Menu item not found");
  await app.prisma.recipeBomLine.deleteMany({ where: { menuItemId } });
  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "recipe_bom_deleted",
    entityId: menuItemId,
    metadata: {},
  });
  return { success: true };
}
