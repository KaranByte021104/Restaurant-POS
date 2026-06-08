import type { DiningTable, Order, Prisma, ReservationStatus, Staff, TableShape, TableStatus } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service.js";
import { getCachedJson, setCachedJson } from "./menu-cache.service.js";
import { emitFloorPlanUpdated, emitTableStatusUpdated } from "./table-socket.service.js";

/** Release table inside a Prisma transaction (order cancel / merge). Cache + socket after commit. */
export async function setTableAvailableInTransaction(
  tx: Prisma.TransactionClient,
  outletId: string,
  tableId: string,
) {
  await tx.diningTable.updateMany({
    where: { id: tableId, outletId, isActive: true },
    data: { status: "available", currentOrderId: null },
  });
}

export const TABLES_CACHE_TTL_SECONDS = 60;

export function tablesCacheKey(outletId: string) {
  return `tables:${outletId}`;
}

export async function invalidateTablesCache(app: FastifyInstance, outletId: string) {
  await app.redis.del(tablesCacheKey(outletId));
}

type TableWithCurrentOrder = DiningTable & {
  currentOrder:
    | (Order & {
        staff: Pick<Staff, "fullName"> | null;
        items: Array<{ quantity: number }>;
      })
    | null;
};

const tableListInclude = {
  currentOrder: {
    include: {
      staff: { select: { fullName: true } },
      items: { where: { isActive: true }, select: { quantity: true } },
    },
  },
} as const;

export function serializeTable(row: TableWithCurrentOrder) {
  const co = row.currentOrder;
  let activeOrder: {
    orderId: string;
    orderStatus: string;
    itemCount: number;
    totalAmount: number;
    createdAt: string;
    staffName: string | null;
  } | null = null;

  if (co) {
    const itemCount = co.items.reduce((s, i) => s + i.quantity, 0);
    activeOrder = {
      orderId: co.id,
      orderStatus: co.status,
      itemCount,
      totalAmount: Number(co.grandTotal),
      createdAt: co.createdAt.toISOString(),
      staffName: co.staff?.fullName ?? null,
    };
  }

  return {
    id: row.id,
    tableName: row.name,
    section: row.section,
    capacity: row.seats,
    status: row.status,
    shape: row.shape,
    posX: Number(row.posX),
    posY: Number(row.posY),
    activeOrder,
  };
}

async function fetchTablesFromDb(app: FastifyInstance, outletId: string): Promise<ReturnType<typeof serializeTable>[]> {
  const rows = await app.prisma.diningTable.findMany({
    where: { outletId, isActive: true },
    orderBy: [{ section: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    include: tableListInclude,
  });
  return rows.map((r) => serializeTable(r as TableWithCurrentOrder));
}

export async function listTablesCached(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const key = tablesCacheKey(outletId);
  const cached = await getCachedJson<ReturnType<typeof serializeTable>[]>(app, key);
  if (cached) return cached;

  const built = await fetchTablesFromDb(app, outletId);
  await app.redis.set(key, JSON.stringify(built), "EX", TABLES_CACHE_TTL_SECONDS);
  return built;
}

async function loadTableRow(app: FastifyInstance, outletId: string, tableId: string) {
  return app.prisma.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
    include: tableListInclude,
  });
}

export async function emitSerializedTable(app: FastifyInstance, outletId: string, tableId: string) {
  const row = await loadTableRow(app, outletId, tableId);
  if (row) emitTableStatusUpdated(outletId, serializeTable(row as TableWithCurrentOrder));
}

function assertStatusTransition(from: TableStatus, to: TableStatus) {
  if (to === "cleaning" && from !== "occupied") {
    throw new ValidationError("Table must be occupied before it can be marked as cleaning.");
  }
}

export async function createTable(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    tableName: string;
    section?: string | null;
    capacity: number;
    posX: number;
    posY: number;
    shape: TableShape;
    sortOrder?: number;
  },
) {
  const outletId = requireOutletId(user);
  try {
    const row = await app.prisma.diningTable.create({
      data: {
        outletId,
        name: input.tableName.trim(),
        section: input.section?.trim() || null,
        seats: input.capacity,
        sortOrder: input.sortOrder ?? 0,
        status: "available",
        shape: input.shape,
        posX: input.posX,
        posY: input.posY,
      },
      include: tableListInclude,
    });
    await invalidateTablesCache(app, outletId);
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "tables",
      action: "table_created",
      entityId: row.id,
      metadata: { name: row.name },
    });
    return serializeTable(row as TableWithCurrentOrder);
  } catch (e: unknown) {
    if (typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002") {
      throw new ConflictError("A table with this name already exists in this outlet.");
    }
    throw e;
  }
}

export async function updateTableConfig(
  app: FastifyInstance,
  user: JwtUser,
  tableId: string,
  patch: Partial<{
    tableName: string;
    section: string | null;
    capacity: number;
    posX: number;
    posY: number;
    shape: TableShape;
    sortOrder: number;
  }>,
) {
  const outletId = requireOutletId(user);
  const existing = await app.prisma.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Table not found");

  const data: Prisma.DiningTableUpdateInput = {};
  if (patch.tableName !== undefined) data.name = patch.tableName.trim();
  if (patch.section !== undefined) data.section = patch.section?.trim() || null;
  if (patch.capacity !== undefined) data.seats = patch.capacity;
  if (patch.posX !== undefined) data.posX = patch.posX;
  if (patch.posY !== undefined) data.posY = patch.posY;
  if (patch.shape !== undefined) data.shape = patch.shape;
  if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder;

  try {
    const row = await app.prisma.diningTable.update({
      where: { id: tableId },
      data,
      include: tableListInclude,
    });
    await invalidateTablesCache(app, outletId);
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "tables",
      action: "table_updated",
      entityId: tableId,
      metadata: patch as Record<string, unknown>,
    });
    return serializeTable(row as TableWithCurrentOrder);
  } catch (e: unknown) {
    if (typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002") {
      throw new ConflictError("A table with this name already exists in this outlet.");
    }
    throw e;
  }
}

export async function softDeleteTable(app: FastifyInstance, user: JwtUser, tableId: string) {
  const outletId = requireOutletId(user);
  const existing = await app.prisma.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Table not found");
  if (existing.status === "occupied" || existing.status === "reserved") {
    throw new ConflictError(`Cannot delete table while status is ${existing.status}.`);
  }

  await app.prisma.diningTable.update({
    where: { id: tableId },
    data: { isActive: false },
  });
  await invalidateTablesCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "tables",
    action: "table_deleted",
    entityId: tableId,
  });
  return { success: true };
}

/** Matches default bulk-add names (`Table 1`, `table 2`) so we can renumber on conflict instead of 409. */
const AUTO_TABLE_NAME = /^Table \d+$/i;

function nextFreeAutoTableName(used: Set<string>): string {
  let k = 1;
  while (used.has(`Table ${k}`)) k += 1;
  const name = `Table ${k}`;
  used.add(name);
  return name;
}

export async function bulkCreateTables(
  app: FastifyInstance,
  user: JwtUser,
  tables: Array<{
    tableName: string;
    section?: string | null;
    capacity: number;
    posX: number;
    posY: number;
    shape: TableShape;
    sortOrder?: number;
  }>,
) {
  const outletId = requireOutletId(user);
  const created = await app.prisma.$transaction(async (tx) => {
    const existing = await tx.diningTable.findMany({
      where: { outletId, isActive: true },
      select: { name: true },
    });
    const used = new Set(existing.map((r) => r.name.trim()));

    const out: TableWithCurrentOrder[] = [];
    for (let i = 0; i < tables.length; i++) {
      const t = tables[i]!;
      let name = t.tableName.trim();
      if (used.has(name)) {
        if (AUTO_TABLE_NAME.test(name)) {
          name = nextFreeAutoTableName(used);
        } else {
          throw new ConflictError(`A table named "${name}" already exists in this outlet.`);
        }
      } else {
        used.add(name);
      }

      const row = await tx.diningTable.create({
        data: {
          outletId,
          name,
          section: t.section?.trim() || null,
          seats: t.capacity,
          sortOrder: t.sortOrder ?? i,
          status: "available",
          shape: t.shape,
          posX: t.posX,
          posY: t.posY,
        },
        include: tableListInclude,
      });
      out.push(row as TableWithCurrentOrder);
    }
    return out;
  });

  await invalidateTablesCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "tables",
    action: "tables_bulk_created",
    entityId: outletId,
    metadata: { count: created.length },
  });
  return created.map((r) => serializeTable(r));
}

export async function updateTableStatus(app: FastifyInstance, user: JwtUser, tableId: string, status: TableStatus) {
  const outletId = requireOutletId(user);
  const existing = await app.prisma.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Table not found");

  assertStatusTransition(existing.status, status);

  const row = await app.prisma.diningTable.update({
    where: { id: tableId },
    data: { status },
    include: tableListInclude,
  });
  await invalidateTablesCache(app, outletId);
  const payload = serializeTable(row as TableWithCurrentOrder);
  emitTableStatusUpdated(outletId, payload);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "tables",
    action: "table_status_changed",
    entityId: tableId,
    metadata: { before: existing.status, after: status },
  });
  return payload;
}

export async function repositionTables(
  app: FastifyInstance,
  user: JwtUser,
  updates: Array<{ id: string; posX: number; posY: number }>,
) {
  const outletId = requireOutletId(user);
  await app.prisma.$transaction(
    updates.map((u) =>
      app.prisma.diningTable.updateMany({
        where: { id: u.id, outletId, isActive: true },
        data: { posX: u.posX, posY: u.posY },
      }),
    ),
  );
  await invalidateTablesCache(app, outletId);
  const positions = updates.map((u) => ({ id: u.id, posX: u.posX, posY: u.posY }));
  emitFloorPlanUpdated(outletId, positions);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "tables",
    action: "floor_plan_repositioned",
    entityId: outletId,
    metadata: { count: updates.length },
  });
  return { success: true, positions };
}

export async function transferTableOrder(app: FastifyInstance, user: JwtUser, sourceTableId: string, targetTableId: string) {
  const outletId = requireOutletId(user);
  if (sourceTableId === targetTableId) {
    throw new ValidationError("Source and target tables must differ.");
  }

  const result = await app.prisma.$transaction(async (tx) => {
    const [source, target] = await Promise.all([
      tx.diningTable.findFirst({ where: { id: sourceTableId, outletId, isActive: true } }),
      tx.diningTable.findFirst({ where: { id: targetTableId, outletId, isActive: true } }),
    ]);
    if (!source) throw new NotFoundError("Source table not found");
    if (!target) throw new NotFoundError("Target table not found");

    const orderId = source.currentOrderId;
    if (source.status !== "occupied" || !orderId) {
      throw new ConflictError("Source table must be occupied with an active order.");
    }
    if (target.status !== "available" || target.currentOrderId) {
      throw new ConflictError("Target table must be available.");
    }

    const order = await tx.order.findFirst({
      where: { id: orderId, outletId, isActive: true, tableId: sourceTableId },
    });
    if (!order) throw new NotFoundError("Active order not found on source table");

    const released = await tx.diningTable.updateMany({
      where: {
        id: sourceTableId,
        outletId,
        isActive: true,
        status: "occupied",
        currentOrderId: orderId,
      },
      data: { status: "available", currentOrderId: null },
    });
    if (released.count !== 1) throw new ConflictError("Could not release source table (modified concurrently).");

    await tx.order.update({
      where: { id: orderId },
      data: { tableId: targetTableId },
    });

    const taken = await tx.diningTable.updateMany({
      where: {
        id: targetTableId,
        outletId,
        isActive: true,
        status: "available",
        currentOrderId: null,
      },
      data: { status: "occupied", currentOrderId: orderId },
    });
    if (taken.count !== 1) throw new ConflictError("Could not occupy target table (modified concurrently).");

    return { orderId };
  });

  await invalidateTablesCache(app, outletId);

  const srcRow = await loadTableRow(app, outletId, sourceTableId);
  const tgtRow = await loadTableRow(app, outletId, targetTableId);
  if (srcRow) emitTableStatusUpdated(outletId, serializeTable(srcRow as TableWithCurrentOrder));
  if (tgtRow) emitTableStatusUpdated(outletId, serializeTable(tgtRow as TableWithCurrentOrder));

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "tables",
    action: "table_transfer",
    entityId: sourceTableId,
    metadata: { sourceTableId, targetTableId, orderId: result.orderId },
  });

  return { success: true, orderId: result.orderId };
}

export async function listTableSections(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const rows = await app.prisma.diningTable.findMany({
    where: { outletId, isActive: true, section: { not: null } },
    select: { section: true },
    distinct: ["section"],
    orderBy: { section: "asc" },
  });
  return rows.map((r) => r.section!).filter((s) => s.trim().length > 0);
}

/** Use inside `prisma.$transaction` when creating a dine-in order. */
export async function setTableOccupiedInTransaction(
  tx: Prisma.TransactionClient,
  outletId: string,
  tableId: string,
  orderId: string,
) {
  const order = await tx.order.findFirst({
    where: { id: orderId, outletId, isActive: true, tableId },
  });
  if (!order) throw new NotFoundError("Order not found for this table");

  const table = await tx.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
  });
  if (!table) throw new NotFoundError("Table not found");
  if (table.currentOrderId && table.currentOrderId !== orderId) {
    throw new ConflictError("Table already has a different active order.");
  }

  const n = await tx.diningTable.updateMany({
    where: { id: tableId, outletId, isActive: true },
    data: { status: "occupied", currentOrderId: orderId },
  });
  if (n.count !== 1) throw new ConflictError("Could not occupy table.");
}

/** Called from order service (Sprint 5) when a dine-in order is seated. */
export async function setTableOccupied(app: FastifyInstance, outletId: string, tableId: string, orderId: string) {
  await app.prisma.$transaction(async (tx) => {
    await setTableOccupiedInTransaction(tx, outletId, tableId, orderId);
  });
  await invalidateTablesCache(app, outletId);
  await emitSerializedTable(app, outletId, tableId);
}

/** Used by reservations (Sprint 19): reserve a table without attaching an order. */
export async function setTableReserved(
  app: FastifyInstance,
  outletId: string,
  tableId: string,
  _reservationId: string,
) {
  const table = await app.prisma.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
  });
  if (!table) throw new NotFoundError("Table not found");
  if (table.currentOrderId) {
    throw new ConflictError("Table has an active order and cannot be reserved.");
  }

  await app.prisma.diningTable.updateMany({
    where: { id: tableId, outletId, isActive: true },
    data: { status: "reserved", currentOrderId: null },
  });
  await invalidateTablesCache(app, outletId);
  await emitSerializedTable(app, outletId, tableId);
}

/** Used by reservations (Sprint 19): occupy table for walk-in seating before order creation. */
export async function setTableOccupiedWithoutOrder(
  app: FastifyInstance,
  outletId: string,
  tableId: string,
) {
  const table = await app.prisma.diningTable.findFirst({
    where: { id: tableId, outletId, isActive: true },
  });
  if (!table) throw new NotFoundError("Table not found");
  if (table.currentOrderId) {
    throw new ConflictError("Table has an active order.");
  }
  await app.prisma.diningTable.updateMany({
    where: { id: tableId, outletId, isActive: true },
    data: { status: "occupied", currentOrderId: null },
  });
  await invalidateTablesCache(app, outletId);
  await emitSerializedTable(app, outletId, tableId);
}

/** Called from order service when an order is completed or cancelled. */
export async function setTableAvailable(app: FastifyInstance, outletId: string, tableId: string) {
  await app.prisma.diningTable.updateMany({
    where: { id: tableId, outletId, isActive: true },
    data: { status: "available", currentOrderId: null },
  });
  await invalidateTablesCache(app, outletId);
  await emitSerializedTable(app, outletId, tableId);
}

/** Sprint 23 — cleanup tables stuck in 'reserved' status without an active reservation. */
export async function cleanupOrphanedReservedTables(app: FastifyInstance) {
  const reservedTables = await app.prisma.diningTable.findMany({
    where: { status: "reserved", isActive: true },
    select: { id: true, outletId: true },
  });

  if (reservedTables.length === 0) return;

  const ACTIVE_STATUSES: ReservationStatus[] = ["pending", "confirmed", "arrived", "seated"];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (const table of reservedTables) {
    const activeRes = await app.prisma.reservation.findFirst({
      where: {
        tableId: table.id,
        isActive: true,
        status: { in: ACTIVE_STATUSES },
        reservationDate: { gte: today },
      },
    });

    if (!activeRes) {
      app.log.info({ tableId: table.id, outletId: table.outletId }, "Cleaning up orphaned reserved table");
      await app.prisma.diningTable.update({
        where: { id: table.id },
        data: { status: "available" },
      });
      await invalidateTablesCache(app, table.outletId);
      await emitSerializedTable(app, table.outletId, table.id);
    }
  }
}

