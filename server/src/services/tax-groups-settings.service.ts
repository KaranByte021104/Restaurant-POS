import { Prisma } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { isValidGstSlab } from "@pos/shared";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service.js";
import { invalidateMenuCaches } from "./menu-cache.service.js";
import { resolveStaffId } from "./staff-order-context.service.js";
import { assertValidHsnCodeOrThrow } from "../utils/hsnCode.js";
import { emitTaxGroupsUpdated } from "./preferences-socket.service.js";

const TAX_CACHE_TTL_SECONDS = 300;

export function taxGroupsCacheKey(outletId: string) {
  return `taxes:${outletId}`;
}

async function getOutletMerchantId(prisma: FastifyInstance["prisma"], outletId: string): Promise<string> {
  const o = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { merchantId: true },
  });
  if (!o) throw new NotFoundError("Outlet not found");
  return o.merchantId;
}

function assertGstConsistency(cgst: Prisma.Decimal, sgst: Prisma.Decimal, igst: Prisma.Decimal) {
  const c = Number(cgst);
  const s = Number(sgst);
  const i = Number(igst);
  if (Math.abs(c - s) > 0.001) {
    throw new ValidationError("CGST and SGST must be equal.");
  }
  const total = c + s;
  if (Math.abs(total - i) > 0.001) {
    throw new ValidationError("IGST must equal CGST + SGST (total GST rate).");
  }
  if (!isValidGstSlab(total)) {
    throw new ValidationError(`Total GST rate must be one of the Indian slabs: 0, 5, 12, 18, or 28%.`);
  }
}

function serializeTaxGroup(
  g: {
    id: string;
    name: string;
    hsnCode: string | null;
    totalRate: Prisma.Decimal;
    cgstRate: Prisma.Decimal;
    sgstRate: Prisma.Decimal;
    igstRate: Prisma.Decimal;
    isInclusive: boolean;
    isActive: boolean;
  },
  linkedItemCount: number,
) {
  return {
    id: g.id,
    name: g.name,
    hsnCode: g.hsnCode,
    totalRate: Number(g.totalRate),
    cgstRate: Number(g.cgstRate),
    sgstRate: Number(g.sgstRate),
    igstRate: Number(g.igstRate),
    isInclusive: g.isInclusive,
    isActive: g.isActive,
    linkedItemCount,
  };
}

export async function listTaxGroupsForOutletSettings(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const key = taxGroupsCacheKey(outletId);
  try {
    const raw = await app.redis.get(key);
    if (raw) return JSON.parse(raw) as ReturnType<typeof serializeTaxGroup>[];
  } catch {
    /* optional redis */
  }

  const merchantId = await getOutletMerchantId(app.prisma, outletId);
  const groups = await app.prisma.taxGroup.findMany({
    where: { merchantId },
    orderBy: { name: "asc" },
  });

  const counts = await app.prisma.menuItem.groupBy({
    by: ["taxGroupId"],
    where: { outletId, isActive: true, taxGroupId: { not: null } },
    _count: { _all: true },
  });
  const countMap = new Map<string, number>();
  for (const row of counts) {
    if (row.taxGroupId) countMap.set(row.taxGroupId, row._count._all);
  }

  const payload = groups.map((g) => serializeTaxGroup(g, countMap.get(g.id) ?? 0));
  try {
    await app.redis.set(key, JSON.stringify(payload), "EX", TAX_CACHE_TTL_SECONDS);
  } catch {
    /* optional redis */
  }
  return payload;
}

async function invalidateTaxCache(app: FastifyInstance, outletId: string) {
  try {
    await app.redis.del(taxGroupsCacheKey(outletId));
  } catch {
    /* optional redis */
  }
  await invalidateMenuCaches(app, outletId);
}

export async function createTaxGroupSetting(
  app: FastifyInstance,
  user: JwtUser,
  body: {
    name: string;
    cgstRate: number;
    sgstRate: number;
    igstRate: number;
    isInclusive: boolean;
    hsnCode?: string | null;
  },
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const merchantId = await getOutletMerchantId(app.prisma, outletId);

  const hsnNorm = body.hsnCode?.trim() ? body.hsnCode.trim() : null;
  assertValidHsnCodeOrThrow(hsnNorm); // Extended Sprint 18

  const cgst = new Prisma.Decimal(body.cgstRate);
  const sgst = new Prisma.Decimal(body.sgstRate);
  const igst = new Prisma.Decimal(body.igstRate);
  assertGstConsistency(cgst, sgst, igst);
  const totalRate = cgst.add(sgst);

  const g = await app.prisma.taxGroup.create({
    data: {
      merchantId,
      name: body.name.trim(),
      hsnCode: hsnNorm,
      cgstRate: cgst,
      sgstRate: sgst,
      igstRate: igst,
      totalRate,
      isInclusive: body.isInclusive,
    },
  });

  await invalidateTaxCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "tax_group_created",
    entityId: g.id,
    metadata: { outletId, name: g.name, totalRate: Number(totalRate) },
  });

  emitTaxGroupsUpdated(outletId);
  return serializeTaxGroup(g, 0);
}

export async function updateTaxGroupSetting(
  app: FastifyInstance,
  user: JwtUser,
  taxGroupId: string,
  body: Partial<{
    name: string;
    cgstRate: number;
    sgstRate: number;
    igstRate: number;
    isInclusive: boolean;
    isActive: boolean;
    hsnCode: string | null;
  }>,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const merchantId = await getOutletMerchantId(app.prisma, outletId);

  const existing = await app.prisma.taxGroup.findFirst({
    where: { id: taxGroupId, merchantId },
  });
  if (!existing) throw new NotFoundError("Tax group not found");

  if (body.hsnCode !== undefined) {
    const hsnNorm = body.hsnCode?.trim() ? body.hsnCode.trim() : null;
    assertValidHsnCodeOrThrow(hsnNorm); // Extended Sprint 18
  }

  let cgst = existing.cgstRate;
  let sgst = existing.sgstRate;
  let igst = existing.igstRate;
  if (body.cgstRate !== undefined) cgst = new Prisma.Decimal(body.cgstRate);
  if (body.sgstRate !== undefined) sgst = new Prisma.Decimal(body.sgstRate);
  if (body.igstRate !== undefined) igst = new Prisma.Decimal(body.igstRate);

  if (body.cgstRate !== undefined || body.sgstRate !== undefined || body.igstRate !== undefined) {
    assertGstConsistency(cgst, sgst, igst);
  }
  const totalRate = cgst.add(sgst);

  const g = await app.prisma.taxGroup.update({
    where: { id: taxGroupId },
    data: {
      ...(body.name !== undefined ? { name: body.name.trim() } : {}),
      ...(body.hsnCode !== undefined
        ? { hsnCode: body.hsnCode?.trim() ? body.hsnCode.trim() : null }
        : {}),
      ...(body.cgstRate !== undefined || body.sgstRate !== undefined || body.igstRate !== undefined
        ? { cgstRate: cgst, sgstRate: sgst, igstRate: igst, totalRate }
        : {}),
      ...(body.isInclusive !== undefined ? { isInclusive: body.isInclusive } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    },
  });

  await invalidateTaxCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "tax_group_updated",
    entityId: g.id,
    metadata: { outletId, patch: body },
  });

  const linked = await app.prisma.menuItem.count({
    where: { outletId, taxGroupId: g.id, isActive: true },
  });
  emitTaxGroupsUpdated(outletId);
  return serializeTaxGroup(g, linked);
}

export async function softDeleteTaxGroupSetting(app: FastifyInstance, user: JwtUser, taxGroupId: string) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const merchantId = await getOutletMerchantId(app.prisma, outletId);

  const existing = await app.prisma.taxGroup.findFirst({
    where: { id: taxGroupId, merchantId },
  });
  if (!existing) throw new NotFoundError("Tax group not found");

  const linked = await app.prisma.menuItem.count({
    where: { outletId, taxGroupId, isActive: true },
  });
  if (linked > 0) {
    throw new ValidationError(
      "This tax group is linked to active menu items. Reassign items to another tax group before deleting.",
    );
  }

  const g = await app.prisma.taxGroup.update({
    where: { id: taxGroupId },
    data: { isActive: false },
  });

  await invalidateTaxCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "tax_group_deleted",
    entityId: g.id,
    metadata: { outletId },
  });

  emitTaxGroupsUpdated(outletId);
  return serializeTaxGroup(g, 0);
}
