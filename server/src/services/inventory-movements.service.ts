import type { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";

const LABELS: Record<string, string> = {
  stock_in: "Stock in",
  adjustment: "Adjustment",
  wastage: "Wastage",
  transfer: "Transfer",
  bom_consumption: "Recipe (order)",
};

function movementLabel(type: string): string {
  return LABELS[type] ?? type;
}

export async function listInventoryMovements(
  app: FastifyInstance,
  outletId: string,
  query: Record<string, unknown>,
) {
  const page = Math.max(1, Number(query.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
  const where: Prisma.StockMovementWhereInput = { outletId, isActive: true };
  if (query.inventoryItemId && typeof query.inventoryItemId === "string") {
    where.inventoryItemId = query.inventoryItemId;
  }
  const typesFromCsv = (raw: string) =>
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  let movementTypes: string[] | null = null;
  const mtMulti = query.movementTypes;
  if (typeof mtMulti === "string" && mtMulti.trim()) {
    movementTypes = typesFromCsv(mtMulti);
  } else if (Array.isArray(mtMulti)) {
    movementTypes = mtMulti.flatMap((x) => (typeof x === "string" ? typesFromCsv(x) : []));
    movementTypes = movementTypes.length ? movementTypes : null;
  } else if (query.movementType && typeof query.movementType === "string") {
    movementTypes = [query.movementType];
  }
  if (movementTypes && movementTypes.length === 1) {
    where.movementType = movementTypes[0];
  } else if (movementTypes && movementTypes.length > 1) {
    where.movementType = { in: movementTypes };
  }
  if (query.staffId && typeof query.staffId === "string") {
    where.staffId = query.staffId;
  }
  const createdAt: Prisma.DateTimeFilter = {};
  if (query.dateFrom && typeof query.dateFrom === "string") {
    createdAt.gte = new Date(query.dateFrom);
  }
  if (query.dateTo && typeof query.dateTo === "string") {
    const d = new Date(query.dateTo);
    d.setHours(23, 59, 59, 999);
    createdAt.lte = d;
  }
  if (Object.keys(createdAt).length > 0) {
    where.createdAt = createdAt;
  }

  const [total, rows] = await Promise.all([
    app.prisma.stockMovement.count({ where }),
    app.prisma.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { inventoryItem: true, staff: true },
    }),
  ]);

  return {
    page,
    pageSize,
    total,
    items: rows.map((m) => ({
      id: m.id,
      itemName: m.inventoryItem.name,
      movementType: m.movementType,
      movementLabel: movementLabel(m.movementType),
      quantity: Number(m.quantity),
      staffName: m.staff?.fullName ?? null,
      notes: m.reason,
      referenceType: m.referenceType,
      referenceId: m.referenceId,
      recordedAt: m.createdAt.toISOString(),
    })),
  };
}
