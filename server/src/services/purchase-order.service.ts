import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { invalidateInventoryItemsCache } from "./inventory-cache.service";
import { formatPoNumber, nextPoSequenceValue } from "./po-sequence.service";
import { recordStockInTx } from "./inventory-stock.service";
import { notifyOwnerDashboardSummary } from "./owner-dashboard-hooks.service.js";

const RECEIVABLE_STATUSES = new Set(["sent", "partially_received"]);

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  partially_received: "Partially received",
  received: "Received",
  closed_with_variance: "Closed with variance",
  cancelled: "Cancelled",
};

function poStatusBadge(status: string) {
  return { status, label: STATUS_LABELS[status] ?? status };
}

function computeLineTotal(lines: Array<{ quantityOrdered: number; unitCost: number }>): Prisma.Decimal {
  let sum = new Prisma.Decimal(0);
  for (const l of lines) {
    sum = sum.add(new Prisma.Decimal(l.quantityOrdered).mul(new Prisma.Decimal(l.unitCost)));
  }
  return sum;
}

export async function listPurchaseOrders(
  app: FastifyInstance,
  outletId: string,
  query: {
    supplierId?: string | null;
    status?: string | null;
    dateFrom?: string | null;
    dateTo?: string | null;
    expectedDateFrom?: string | null;
    expectedDateTo?: string | null;
    page?: number;
    pageSize?: number;
  },
) {
  const page = query.page ?? 1;
  const pageSize = Math.min(query.pageSize ?? 20, 100);
  const where: Prisma.PurchaseOrderWhereInput = {
    outletId,
    isActive: true,
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          createdAt: {
            ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
            ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
          },
        }
      : {}),
    ...(query.expectedDateFrom || query.expectedDateTo
      ? {
          expectedDate: {
            ...(query.expectedDateFrom ? { gte: new Date(query.expectedDateFrom) } : {}),
            ...(query.expectedDateTo ? { lte: new Date(query.expectedDateTo) } : {}),
          },
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    app.prisma.purchaseOrder.count({ where }),
    app.prisma.purchaseOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        supplier: { select: { name: true } },
        lines: { where: { isActive: true }, select: { id: true } },
      },
    }),
  ]);

  return {
    page,
    pageSize,
    total,
    items: rows.map((o) => ({
      id: o.id,
      poNumber: o.poNumber,
      supplierName: o.supplier.name,
      statusBadge: poStatusBadge(o.status),
      expectedDeliveryDate: o.expectedDate?.toISOString() ?? null,
      totalAmount: Number(o.totalAmount),
      itemCount: o.lines.length,
      createdAt: o.createdAt.toISOString(),
    })),
  };
}

export async function getPurchaseOrderDetail(app: FastifyInstance, outletId: string, id: string) {
  const po = await app.prisma.purchaseOrder.findFirst({
    where: { id, outletId, isActive: true },
    include: {
      supplier: true,
      lines: {
        where: { isActive: true },
        include: { inventoryItem: { select: { id: true, name: true, unit: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!po) throw new NotFoundError("Purchase order not found");

  const batches = await app.prisma.inventoryBatch.findMany({
    where: { outletId, purchaseOrderId: id, isActive: true },
    orderBy: { receivedAt: "desc" },
    include: {
      inventoryItem: { select: { name: true } },
      receivedBy: { select: { fullName: true } },
    },
  });

  return {
    id: po.id,
    poNumber: po.poNumber,
    status: po.status,
    statusBadge: poStatusBadge(po.status),
    expectedDeliveryDate: po.expectedDate?.toISOString() ?? null,
    notes: po.notes,
    totalAmount: Number(po.totalAmount),
    createdAt: po.createdAt.toISOString(),
    supplier: {
      id: po.supplier.id,
      name: po.supplier.name,
      contactName: po.supplier.contactName,
      phone: po.supplier.phone,
      email: po.supplier.email,
      address: po.supplier.address,
      gstin: po.supplier.gstin,
      paymentTerms: po.supplier.paymentTerms,
    },
    lineItems: po.lines.map((l) => ({
      id: l.id,
      inventoryItemId: l.inventoryItemId,
      itemName: l.inventoryItem.name,
      unit: l.inventoryItem.unit,
      quantityOrdered: Number(l.quantityOrdered),
      quantityReceived: Number(l.quantityReceived),
      unitCost: Number(l.unitCost),
    })),
    receiptHistory: batches.map((b) => ({
      batchId: b.id,
      inventoryItemId: b.inventoryItemId,
      itemName: b.inventoryItem.name,
      quantityReceived: Number(b.quantityReceived),
      unitCost: Number(b.unitCost),
      expiryDate: b.expiryDate?.toISOString() ?? null,
      receivedAt: b.receivedAt.toISOString(),
      receivedByName: b.receivedBy?.fullName ?? null,
    })),
  };
}

export async function createPurchaseOrder(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  body: {
    supplierId: string;
    expectedDeliveryDate?: string | null;
    notes?: string | null;
    lineItems: Array<{ inventoryItemId: string; quantityOrdered: number; unitCost: number }>;
  },
) {
  if (!body.lineItems?.length) throw new ValidationError("lineItems must contain at least one row.");

  const outlet = await app.prisma.outlet.findFirst({
    where: { id: outletId, merchantId, isActive: true },
  });
  if (!outlet) throw new NotFoundError("Outlet not found");

  const supplier = await app.prisma.supplier.findFirst({
    where: { id: body.supplierId, merchantId, isActive: true },
  });
  if (!supplier) throw new NotFoundError("Supplier not found");

  for (const line of body.lineItems) {
    const item = await app.prisma.inventoryItem.findFirst({
      where: { id: line.inventoryItemId, outletId, isActive: true },
    });
    if (!item) throw new ValidationError(`Invalid inventory item: ${line.inventoryItemId}`);
    if (line.quantityOrdered <= 0) throw new ValidationError("quantityOrdered must be positive.");
    if (line.unitCost < 0) throw new ValidationError("unitCost must be non-negative.");
  }

  const totalAmount = computeLineTotal(body.lineItems);

  const po = await app.prisma.$transaction(async (tx) => {
    const seq = await nextPoSequenceValue(tx, outletId);
    const poNumber = formatPoNumber(outlet.timezone, seq);
    const created = await tx.purchaseOrder.create({
      data: {
        outletId,
        supplierId: body.supplierId,
        poNumber,
        status: "draft",
        expectedDate: body.expectedDeliveryDate ? new Date(body.expectedDeliveryDate) : null,
        notes: body.notes?.trim() || null,
        totalAmount,
        lines: {
          create: body.lineItems.map((l) => ({
            inventoryItemId: l.inventoryItemId,
            quantityOrdered: new Prisma.Decimal(l.quantityOrdered),
            quantityReceived: new Prisma.Decimal(0),
            unitCost: new Prisma.Decimal(l.unitCost),
          })),
        },
      },
    });
    return created;
  });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "purchase_order_created",
    entityId: po.id,
    metadata: { poNumber: po.poNumber, supplierId: body.supplierId, totalAmount: Number(totalAmount) },
  });

  return { id: po.id, poNumber: po.poNumber };
}

export async function patchPurchaseOrderDraft(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  id: string,
  body: {
    expectedDeliveryDate?: string | null;
    notes?: string | null;
    lineItems?: Array<{ inventoryItemId: string; quantityOrdered: number; unitCost: number }>;
  },
) {
  const existing = await app.prisma.purchaseOrder.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Purchase order not found");
  if (existing.status !== "draft") throw new ConflictError("Only draft purchase orders can be edited.");

  if (body.lineItems) {
    if (!body.lineItems.length) throw new ValidationError("lineItems must contain at least one row.");
    for (const line of body.lineItems) {
      const item = await app.prisma.inventoryItem.findFirst({
        where: { id: line.inventoryItemId, outletId, isActive: true },
      });
      if (!item) throw new ValidationError(`Invalid inventory item: ${line.inventoryItemId}`);
      if (line.quantityOrdered <= 0) throw new ValidationError("quantityOrdered must be positive.");
      if (line.unitCost < 0) throw new ValidationError("unitCost must be non-negative.");
    }
  }

  const totalAmount = body.lineItems ? computeLineTotal(body.lineItems) : undefined;

  await app.prisma.$transaction(async (tx) => {
    if (body.lineItems) {
      await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: id } });
      await tx.purchaseOrderLine.createMany({
        data: body.lineItems.map((l) => ({
          id: randomUUID(),
          purchaseOrderId: id,
          inventoryItemId: l.inventoryItemId,
          quantityOrdered: new Prisma.Decimal(l.quantityOrdered),
          quantityReceived: new Prisma.Decimal(0),
          unitCost: new Prisma.Decimal(l.unitCost),
        })),
      });
    }
    await tx.purchaseOrder.update({
      where: { id },
      data: {
        ...(body.expectedDeliveryDate !== undefined
          ? { expectedDate: body.expectedDeliveryDate ? new Date(body.expectedDeliveryDate) : null }
          : {}),
        ...(body.notes !== undefined ? { notes: body.notes?.trim() || null } : {}),
        ...(totalAmount !== undefined ? { totalAmount } : {}),
      },
    });
  });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "purchase_order_updated",
    entityId: id,
    metadata: body,
  });

  return getPurchaseOrderDetail(app, outletId, id);
}

export async function sendPurchaseOrder(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  id: string,
) {
  const po = await app.prisma.purchaseOrder.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!po) throw new NotFoundError("Purchase order not found");
  if (po.status !== "draft") throw new ConflictError("Only draft purchase orders can be sent.");

  await app.prisma.purchaseOrder.update({ where: { id }, data: { status: "sent" } });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "purchase_order_sent",
    entityId: id,
    metadata: { poNumber: po.poNumber },
  });

  return { id, status: "sent" };
}

export async function cancelPurchaseOrder(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  id: string,
  reason: string,
) {
  const po = await app.prisma.purchaseOrder.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!po) throw new NotFoundError("Purchase order not found");
  if (po.status !== "draft" && po.status !== "sent") {
    throw new ConflictError("Only draft or sent purchase orders can be cancelled.");
  }

  await app.prisma.purchaseOrder.update({
    where: { id },
    data: { status: "cancelled" },
  });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "purchase_order_cancelled",
    entityId: id,
    metadata: { poNumber: po.poNumber, reason },
  });

  return { id, status: "cancelled" };
}

export async function receivePurchaseOrder(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string | null,
  id: string,
  body: {
    receivedItems: Array<{
      lineItemId: string;
      quantityReceived: number;
      unitCost: number;
      expiryDate?: string | null;
    }>;
    /** When true, marks supplier delivery complete; if any line is short, status becomes `closed_with_variance`. */
    deliveryComplete?: boolean;
  },
) {
  if (!body.receivedItems?.length) throw new ValidationError("receivedItems must not be empty.");
  const lineIds = new Set(body.receivedItems.map((r) => r.lineItemId));
  if (lineIds.size !== body.receivedItems.length) {
    throw new ValidationError("Each lineItemId may appear only once per receive request.");
  }

  const po = await app.prisma.purchaseOrder.findFirst({
    where: { id, outletId, isActive: true },
    include: {
      lines: { where: { isActive: true } },
      supplier: true,
    },
  });
  if (!po) throw new NotFoundError("Purchase order not found");
  if (!RECEIVABLE_STATUSES.has(po.status)) {
    throw new ConflictError("Purchase order cannot receive stock in its current status.");
  }

  const lineMap = new Map(po.lines.map((l) => [l.id, l]));
  const variances: Array<Record<string, unknown>> = [];

  for (const row of body.receivedItems) {
    const line = lineMap.get(row.lineItemId);
    if (!line) throw new ValidationError(`Unknown line item: ${row.lineItemId}`);
    if (row.quantityReceived <= 0) throw new ValidationError("quantityReceived must be positive.");
    const ordered = line.quantityOrdered;
    const already = line.quantityReceived;
    const max = ordered.sub(already);
    if (new Prisma.Decimal(row.quantityReceived).gt(max)) {
      throw new ValidationError(
        `quantityReceived exceeds remaining for line ${row.lineItemId} (max ${Number(max)}).`,
      );
    }
  }

  await app.prisma.$transaction(async (tx) => {
    for (const row of body.receivedItems) {
      const line = lineMap.get(row.lineItemId)!;
      const qty = new Prisma.Decimal(row.quantityReceived);
      await recordStockInTx(tx, outletId, staffId, {
        inventoryItemId: line.inventoryItemId,
        quantityReceived: row.quantityReceived,
        unitCost: row.unitCost,
        expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
        supplierId: po.supplierId,
        purchaseOrderId: po.id,
        receivedById: staffId,
      });

      const nextRecv = line.quantityReceived.add(qty);
      await tx.purchaseOrderLine.update({
        where: { id: line.id },
        data: { quantityReceived: nextRecv },
      });
      line.quantityReceived = nextRecv;

      const ord = Number(line.quantityOrdered);
      const got = Number(nextRecv);
      if (got !== ord) {
        variances.push({ lineItemId: line.id, ordered: ord, receivedTotal: got });
      }
    }

    const refreshed = await tx.purchaseOrderLine.findMany({
      where: { purchaseOrderId: id, isActive: true },
    });
    const allFull = refreshed.every((l) => l.quantityReceived.gte(l.quantityOrdered));

    let nextStatus: string;
    if (allFull) {
      nextStatus = "received";
    } else if (body.deliveryComplete) {
      nextStatus = "closed_with_variance";
    } else {
      nextStatus = "partially_received";
    }

    await tx.purchaseOrder.update({
      where: { id },
      data: { status: nextStatus },
    });
  });

  await invalidateInventoryItemsCache(app, outletId);
  await notifyOwnerDashboardSummary(app, merchantId, outletId);

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "purchase_order_received",
    entityId: id,
    metadata: {
      poNumber: po.poNumber,
      receivedItems: body.receivedItems,
      variances,
      deliveryComplete: Boolean(body.deliveryComplete),
    },
  });

  return getPurchaseOrderDetail(app, outletId, id);
}
