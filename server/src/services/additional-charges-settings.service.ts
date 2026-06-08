import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { JwtUser } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service.js";
import { resolveStaffId } from "./staff-order-context.service.js";
import { emitAdditionalChargesUpdated } from "./preferences-socket.service.js";

export type ChargeAppliesToApi = "all" | "dine_in" | "takeaway" | "delivery";

function appliesToFlags(appliesTo: ChargeAppliesToApi) {
  if (appliesTo === "all") {
    return { appliesToDineIn: true, appliesToTakeaway: true, appliesToDelivery: true };
  }
  return {
    appliesToDineIn: appliesTo === "dine_in",
    appliesToTakeaway: appliesTo === "takeaway",
    appliesToDelivery: appliesTo === "delivery",
  };
}

function toAppliesToApi(c: {
  appliesToDineIn: boolean;
  appliesToTakeaway: boolean;
  appliesToDelivery: boolean;
}): ChargeAppliesToApi {
  if (c.appliesToDineIn && c.appliesToTakeaway && c.appliesToDelivery) return "all";
  if (c.appliesToDineIn && !c.appliesToTakeaway && !c.appliesToDelivery) return "dine_in";
  if (!c.appliesToDineIn && c.appliesToTakeaway && !c.appliesToDelivery) return "takeaway";
  if (!c.appliesToDineIn && !c.appliesToTakeaway && c.appliesToDelivery) return "delivery";
  return "all";
}

async function getOutletMerchantId(prisma: FastifyInstance["prisma"], outletId: string): Promise<string> {
  const o = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { merchantId: true },
  });
  if (!o) throw new NotFoundError("Outlet not found");
  return o.merchantId;
}

async function assertTaxGroupForMerchant(
  prisma: FastifyInstance["prisma"],
  taxGroupId: string,
  merchantId: string,
) {
  const tg = await prisma.taxGroup.findFirst({
    where: { id: taxGroupId, merchantId, isActive: true },
    select: { id: true },
  });
  if (!tg) throw new ValidationError("taxGroupId must reference an active tax group for this merchant.");
}

function serializeCharge(
  c: {
    id: string;
    name: string;
    amountType: "flat" | "percent";
    value: Prisma.Decimal;
    isTaxable: boolean;
    taxGroupId: string | null;
    appliesToDineIn: boolean;
    appliesToTakeaway: boolean;
    appliesToDelivery: boolean;
    isActive: boolean;
    sortOrder: number;
  },
  taxGroupName: string | null,
) {
  return {
    id: c.id,
    name: c.name,
    chargeType: c.amountType === "percent" ? "percentage" : "flat",
    chargeValue: Number(c.value),
    appliesTo: toAppliesToApi(c),
    isTaxable: c.isTaxable,
    taxGroupId: c.taxGroupId,
    taxGroupName,
    isActive: c.isActive,
    sortOrder: c.sortOrder,
  };
}

export async function listAdditionalChargesSettings(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const rows = await app.prisma.additionalCharge.findMany({
    where: { outletId },
    include: { taxGroup: { select: { name: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map((c) => serializeCharge(c, c.taxGroup?.name ?? null));
}

export async function createAdditionalChargeSetting(
  app: FastifyInstance,
  user: JwtUser,
  body: {
    name: string;
    chargeType: "percentage" | "flat";
    chargeValue: number;
    appliesTo: ChargeAppliesToApi;
    isTaxable: boolean;
    taxGroupId?: string | null;
  },
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const merchantId = await getOutletMerchantId(app.prisma, outletId);

  if (body.chargeValue <= 0) throw new ValidationError("chargeValue must be greater than 0.");
  if (body.isTaxable) {
    if (!body.taxGroupId) throw new ValidationError("taxGroupId is required when isTaxable is true.");
    await assertTaxGroupForMerchant(app.prisma, body.taxGroupId, merchantId);
  }

  const flags = appliesToFlags(body.appliesTo);
  const c = await app.prisma.additionalCharge.create({
    data: {
      outletId,
      name: body.name.trim(),
      amountType: body.chargeType === "percentage" ? "percent" : "flat",
      value: new Prisma.Decimal(body.chargeValue),
      isTaxable: body.isTaxable,
      taxGroupId: body.isTaxable ? body.taxGroupId! : null,
      ...flags,
    },
    include: { taxGroup: { select: { name: true } } },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "additional_charge_created",
    entityId: c.id,
    metadata: { outletId, name: c.name },
  });

  emitAdditionalChargesUpdated(outletId);
  return serializeCharge(c, c.taxGroup?.name ?? null);
}

export async function updateAdditionalChargeSetting(
  app: FastifyInstance,
  user: JwtUser,
  chargeId: string,
  body: Partial<{
    name: string;
    chargeType: "percentage" | "flat";
    chargeValue: number;
    appliesTo: ChargeAppliesToApi;
    isTaxable: boolean;
    taxGroupId: string | null;
    isActive: boolean;
    sortOrder: number;
  }>,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);
  const merchantId = await getOutletMerchantId(app.prisma, outletId);

  const existing = await app.prisma.additionalCharge.findFirst({
    where: { id: chargeId, outletId },
  });
  if (!existing) throw new NotFoundError("Additional charge not found");

  const nextIsTaxable = body.isTaxable ?? existing.isTaxable;
  let nextTaxGroupId = body.taxGroupId !== undefined ? body.taxGroupId : existing.taxGroupId;
  if (!nextIsTaxable) nextTaxGroupId = null;
  if (nextIsTaxable) {
    if (!nextTaxGroupId) throw new ValidationError("taxGroupId is required when isTaxable is true.");
    await assertTaxGroupForMerchant(app.prisma, nextTaxGroupId, merchantId);
  }

  if (body.chargeValue !== undefined && body.chargeValue <= 0) {
    throw new ValidationError("chargeValue must be greater than 0.");
  }

  const flags = body.appliesTo !== undefined ? appliesToFlags(body.appliesTo) : {};

  const c = await app.prisma.additionalCharge.update({
    where: { id: chargeId },
    data: {
      ...(body.name !== undefined ? { name: body.name.trim() } : {}),
      ...(body.chargeType !== undefined
        ? { amountType: body.chargeType === "percentage" ? "percent" : "flat" }
        : {}),
      ...(body.chargeValue !== undefined ? { value: new Prisma.Decimal(body.chargeValue) } : {}),
      isTaxable: nextIsTaxable,
      taxGroupId: nextTaxGroupId,
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      ...flags,
    },
    include: { taxGroup: { select: { name: true } } },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "additional_charge_updated",
    entityId: c.id,
    metadata: { outletId, patch: body },
  });

  emitAdditionalChargesUpdated(outletId);
  return serializeCharge(c, c.taxGroup?.name ?? null);
}

export async function deleteAdditionalChargeSetting(app: FastifyInstance, user: JwtUser, chargeId: string) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const existing = await app.prisma.additionalCharge.findFirst({
    where: { id: chargeId, outletId },
  });
  if (!existing) throw new NotFoundError("Additional charge not found");

  const historyCount = await app.prisma.orderCharge.count({
    where: {
      additionalChargeId: chargeId,
      order: { status: { in: ["billed", "completed"] } },
    },
  });

  if (historyCount > 0) {
    const c = await app.prisma.additionalCharge.update({
      where: { id: chargeId },
      data: { isActive: false },
      include: { taxGroup: { select: { name: true } } },
    });
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: staffId,
      module: "settings",
      action: "additional_charge_soft_deleted",
      entityId: c.id,
      metadata: { outletId, reason: "order_history" },
    });
    emitAdditionalChargesUpdated(outletId);
    return { ...serializeCharge(c, c.taxGroup?.name ?? null), deleted: false as const };
  }

  await app.prisma.additionalCharge.delete({ where: { id: chargeId } });
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "additional_charge_deleted",
    entityId: chargeId,
    metadata: { outletId },
  });
  emitAdditionalChargesUpdated(outletId);
  return { id: chargeId, deleted: true as const };
}
