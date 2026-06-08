import type { FastifyInstance } from "fastify";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";

/** Indian GSTIN: 15 alphanumeric characters per standard structure. */
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const TERMINAL_PO_STATUSES = new Set(["received", "closed_with_variance", "cancelled"]);

function assertGstin(value: string | null | undefined): void {
  if (value == null || value === "") return;
  if (value.length !== 15 || !GSTIN_REGEX.test(value)) {
    throw new ValidationError("gstin must be a valid 15-character GSTIN.");
  }
}

export async function listSuppliers(
  app: FastifyInstance,
  merchantId: string,
  query: { search?: string | null },
) {
  const where = {
    merchantId,
    isActive: true,
    ...(query.search?.trim()
      ? { name: { contains: query.search.trim(), mode: "insensitive" as const } }
      : {}),
  };

  const suppliers = await app.prisma.supplier.findMany({
    where,
    orderBy: { name: "asc" },
  });
  if (suppliers.length === 0) return [];

  const ids = suppliers.map((s) => s.id);
  const groups = await app.prisma.purchaseOrder.groupBy({
    by: ["supplierId"],
    where: {
      supplierId: { in: ids },
      isActive: true,
      status: { notIn: [...TERMINAL_PO_STATUSES] },
    },
    _count: { _all: true },
  });
  const countMap = new Map(groups.map((g) => [g.supplierId, g._count._all]));

  return suppliers.map((s) => ({
    id: s.id,
    name: s.name,
    contactName: s.contactName,
    phone: s.phone,
    email: s.email,
    address: s.address,
    gstin: s.gstin,
    paymentTerms: s.paymentTerms,
    activeOrderCount: countMap.get(s.id) ?? 0,
    createdAt: s.createdAt.toISOString(),
  }));
}

export async function createSupplier(
  app: FastifyInstance,
  merchantId: string,
  staffId: string | null,
  body: {
    name: string;
    contactName?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    gstin?: string | null;
    paymentTerms?: string | null;
  },
) {
  assertGstin(body.gstin ?? null);
  const s = await app.prisma.supplier.create({
    data: {
      merchantId,
      name: body.name.trim(),
      contactName: body.contactName?.trim() || null,
      phone: body.phone?.trim() || null,
      email: body.email?.trim() || null,
      address: body.address?.trim() || null,
      gstin: body.gstin?.trim().toUpperCase() || null,
      paymentTerms: body.paymentTerms?.trim() || null,
    },
  });
  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "supplier_created",
    entityId: s.id,
    metadata: { name: s.name },
  });
  return { id: s.id };
}

export async function getSupplierDetail(app: FastifyInstance, merchantId: string, id: string) {
  const s = await app.prisma.supplier.findFirst({
    where: { id, merchantId },
  });
  if (!s) throw new NotFoundError("Supplier not found");

  const orders = await app.prisma.purchaseOrder.findMany({
    where: { supplierId: id, isActive: true },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      poNumber: true,
      status: true,
      totalAmount: true,
      expectedDate: true,
      createdAt: true,
    },
  });

  return {
    id: s.id,
    isActive: s.isActive,
    name: s.name,
    contactName: s.contactName,
    phone: s.phone,
    email: s.email,
    address: s.address,
    gstin: s.gstin,
    paymentTerms: s.paymentTerms,
    createdAt: s.createdAt.toISOString(),
    purchaseOrders: orders.map((o) => ({
      id: o.id,
      poNumber: o.poNumber,
      status: o.status,
      totalAmount: Number(o.totalAmount),
      expectedDeliveryDate: o.expectedDate?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
    })),
  };
}

export async function patchSupplier(
  app: FastifyInstance,
  merchantId: string,
  staffId: string | null,
  id: string,
  body: Record<string, unknown>,
) {
  const existing = await app.prisma.supplier.findFirst({
    where: { id, merchantId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Supplier not found");

  const allowed = [
    "name",
    "contactName",
    "phone",
    "email",
    "address",
    "gstin",
    "paymentTerms",
  ] as const;
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const data: Record<string, unknown> = {};

  for (const key of allowed) {
    if (body[key] !== undefined) {
      before[key] = (existing as Record<string, unknown>)[key];
      let v = body[key];
      if (typeof v === "string") v = v.trim() || null;
      if (key === "gstin" && typeof v === "string") v = v.toUpperCase();
      after[key] = v;
      data[key] = v;
    }
  }

  if (body.gstin !== undefined) assertGstin((after.gstin as string) ?? null);

  if (Object.keys(data).length === 0) {
    return { id: existing.id, updated: false };
  }

  const updated = await app.prisma.supplier.update({
    where: { id },
    data: data as object,
  });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "supplier_updated",
    entityId: id,
    metadata: { before, after },
  });

  return {
    id: updated.id,
    name: updated.name,
    contactName: updated.contactName,
    phone: updated.phone,
    email: updated.email,
    address: updated.address,
    gstin: updated.gstin,
    paymentTerms: updated.paymentTerms,
  };
}

export async function softDeleteSupplier(app: FastifyInstance, merchantId: string, staffId: string | null, id: string) {
  const existing = await app.prisma.supplier.findFirst({
    where: { id, merchantId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Supplier not found");

  const open = await app.prisma.purchaseOrder.findFirst({
    where: {
      supplierId: id,
      isActive: true,
      status: { notIn: [...TERMINAL_PO_STATUSES] },
    },
  });
  if (open) {
    throw new ConflictError("Cannot deactivate supplier with open purchase orders.");
  }

  await app.prisma.supplier.update({ where: { id }, data: { isActive: false } });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "supplier_deactivated",
    entityId: id,
    metadata: { name: existing.name },
  });

  return { success: true };
}
