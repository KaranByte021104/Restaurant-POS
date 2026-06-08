import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import {
  getCachedInventoryItemsList,
  invalidateInventoryItemsCache,
  setCachedInventoryItemsList,
} from "./inventory-cache.service";

function serializeItem(
  row: {
    id: string;
    name: string;
    sku: string | null;
    unit: string;
    currentStock: Prisma.Decimal;
    reorderLevel: Prisma.Decimal;
    trackExpiry: boolean;
    expiryAlertDays: number;
    valuationMethod: string;
    category: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  },
  nearestExpiry: Date | null,
  now: Date,
) {
  const threshold = row.reorderLevel;
  const isLowStock = row.currentStock.lte(threshold);
  const isExpiringSoon =
    row.trackExpiry &&
    nearestExpiry != null &&
    nearestExpiry.getTime() - now.getTime() <= row.expiryAlertDays * 86_400_000;
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    currentStock: Number(row.currentStock),
    reorderThreshold: Number(row.reorderLevel),
    trackExpiry: row.trackExpiry,
    expiryAlertDays: row.expiryAlertDays,
    valuationMethod: row.valuationMethod,
    category: row.category,
    isLowStock,
    nearestExpiryDate: nearestExpiry?.toISOString() ?? null,
    isExpiringSoon,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function loadNearestExpiries(
  prisma: FastifyInstance["prisma"],
  itemIds: string[],
): Promise<Map<string, Date>> {
  const map = new Map<string, Date>();
  if (itemIds.length === 0) return map;
  const rows = await prisma.inventoryBatch.groupBy({
    by: ["inventoryItemId"],
    where: {
      inventoryItemId: { in: itemIds },
      isActive: true,
      quantityRemaining: { gt: 0 },
      expiryDate: { not: null },
    },
    _min: { expiryDate: true },
  });
  for (const r of rows) {
    if (r._min.expiryDate) map.set(r.inventoryItemId, r._min.expiryDate);
  }
  return map;
}

export async function listInventoryItems(app: FastifyInstance, outletId: string, query: Record<string, unknown>) {
  const now = new Date();
  const hasFilters = Boolean(query.isLowStock || query.category || query.search);
  const where: Prisma.InventoryItemWhereInput = { outletId, isActive: true };
  if (query.category && typeof query.category === "string") {
    where.category = query.category;
  }
  if (query.search && typeof query.search === "string") {
    where.name = { contains: query.search.trim(), mode: "insensitive" };
  }

  if (!hasFilters) {
    const cached = await getCachedInventoryItemsList(app, outletId);
    if (cached) return JSON.parse(cached) as unknown[];
  }

  let rows = await app.prisma.inventoryItem.findMany({
    where,
    orderBy: { name: "asc" },
  });

  if (query.isLowStock === "true" || query.isLowStock === "1" || query.isLowStock === true) {
    rows = rows.filter((r) => r.currentStock.lte(r.reorderLevel));
  }

  const ids = rows.map((r) => r.id);
  const expMap = await loadNearestExpiries(app.prisma, ids);
  const out = rows.map((r) => serializeItem(r, expMap.get(r.id) ?? null, now));

  if (!hasFilters) {
    await setCachedInventoryItemsList(app, outletId, JSON.stringify(out));
  }
  return out;
}

export async function getInventoryItemDetail(app: FastifyInstance, outletId: string, id: string) {
  const row = await app.prisma.inventoryItem.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!row) throw new NotFoundError("Inventory item not found");
  const now = new Date();
  const expMap = await loadNearestExpiries(app.prisma, [id]);
  const batches = await app.prisma.inventoryBatch.findMany({
    where: { inventoryItemId: id, isActive: true },
    orderBy: { receivedAt: "asc" },
    include: { supplier: true, purchaseOrder: true },
  });
  const movements = await app.prisma.stockMovement.findMany({
    where: { inventoryItemId: id, isActive: true },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { staff: true },
  });
  return {
    ...serializeItem(row, expMap.get(id) ?? null, now),
    batches: batches.map((b) => ({
      id: b.id,
      quantityReceived: Number(b.quantityReceived),
      quantityRemaining: Number(b.quantityRemaining),
      unitCost: Number(b.unitCost),
      expiryDate: b.expiryDate?.toISOString() ?? null,
      supplierName: b.supplier?.name ?? null,
      purchaseOrderNumber: b.purchaseOrder?.poNumber ?? null,
      receivedAt: b.receivedAt.toISOString(),
    })),
    movements: movements.map((m) => ({
      id: m.id,
      movementType: m.movementType,
      quantity: Number(m.quantity),
      reason: m.reason,
      referenceType: m.referenceType,
      referenceId: m.referenceId,
      staffName: m.staff?.fullName ?? null,
      recordedAt: m.createdAt.toISOString(),
    })),
  };
}

export async function createInventoryItem(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  body: Record<string, unknown>,
) {
  const name = String(body.name ?? "").trim();
  if (name.length < 1) throw new ValidationError("name is required");
  const sku = body.sku != null && String(body.sku).trim() ? String(body.sku).trim() : null;
  if (sku) {
    const clash = await app.prisma.inventoryItem.findFirst({
      where: { outletId, sku, isActive: true },
    });
    if (clash) throw new ConflictError("SKU already in use for this outlet.");
  }
  const row = await app.prisma.inventoryItem.create({
    data: {
      outletId,
      name,
      sku,
      unit: String(body.unit ?? "unit"),
      currentStock: new Prisma.Decimal(0),
      reorderLevel: new Prisma.Decimal(String(body.reorderThreshold ?? body.reorderLevel ?? 0)),
      trackExpiry: Boolean(body.trackExpiry ?? false),
      expiryAlertDays: Number(body.expiryAlertDays ?? 7),
      valuationMethod: String(body.valuationMethod ?? "fifo"),
      category: body.category != null ? String(body.category) : null,
      metadata: body.metadata as object | undefined,
    },
  });
  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "inventory_item_created",
    entityId: row.id,
    metadata: { name: row.name },
  });
  const now = new Date();
  return serializeItem(row, null, now);
}

export async function patchInventoryItem(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  id: string,
  body: Record<string, unknown>,
) {
  const existing = await app.prisma.inventoryItem.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Inventory item not found");

  if (body.sku !== undefined && body.sku != null && String(body.sku).trim()) {
    const sku = String(body.sku).trim();
    const clash = await app.prisma.inventoryItem.findFirst({
      where: { outletId, sku, isActive: true, NOT: { id } },
    });
    if (clash) throw new ConflictError("SKU already in use for this outlet.");
  }

  const data: Prisma.InventoryItemUpdateInput = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.sku !== undefined) data.sku = body.sku == null || !String(body.sku).trim() ? null : String(body.sku).trim();
  if (body.unit !== undefined) data.unit = String(body.unit);
  if (body.reorderThreshold !== undefined || body.reorderLevel !== undefined) {
    data.reorderLevel = new Prisma.Decimal(String(body.reorderThreshold ?? body.reorderLevel ?? 0));
  }
  if (body.trackExpiry !== undefined) data.trackExpiry = Boolean(body.trackExpiry);
  if (body.expiryAlertDays !== undefined) data.expiryAlertDays = Number(body.expiryAlertDays);
  if (body.category !== undefined) data.category = body.category == null ? null : String(body.category);
  if (body.metadata !== undefined) data.metadata = body.metadata as object;
  if (body.valuationMethod !== undefined) {
    // TODO: recalculate weighted average cost when switching to WAC
    data.valuationMethod = String(body.valuationMethod);
  }

  const row = await app.prisma.inventoryItem.update({
    where: { id },
    data,
  });
  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "inventory_item_updated",
    entityId: id,
    metadata: { fields: Object.keys(body) },
  });
  const now = new Date();
  const expMap = await loadNearestExpiries(app.prisma, [id]);
  return serializeItem(row, expMap.get(id) ?? null, now);
}

export async function softDeleteInventoryItem(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  id: string,
) {
  const bom = await app.prisma.recipeBomLine.findFirst({
    where: {
      inventoryItemId: id,
      isActive: true,
      menuItem: { isActive: true },
    },
  });
  if (bom) throw new ConflictError("Cannot delete: item is used in an active menu recipe BOM.");

  await app.prisma.inventoryItem.update({
    where: { id },
    data: { isActive: false },
  });
  await invalidateInventoryItemsCache(app, outletId);
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "inventory_item_deleted",
    entityId: id,
    metadata: {},
  });
  return { success: true };
}
