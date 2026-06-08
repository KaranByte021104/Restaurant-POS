import { Prisma, type OutletCustomFieldType } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { JwtUser } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service";
import { resolveStaffId } from "./staff-order-context.service";

export type CustomFieldAppliesTo = "all" | "dine_in" | "takeaway" | "delivery";

function appliesToFlags(appliesTo: CustomFieldAppliesTo) {
  if (appliesTo === "all") {
    return { appliesToDineIn: true, appliesToTakeaway: true, appliesToDelivery: true };
  }
  return {
    appliesToDineIn: appliesTo === "dine_in",
    appliesToTakeaway: appliesTo === "takeaway",
    appliesToDelivery: appliesTo === "delivery",
  };
}

function toAppliesToApi(f: {
  appliesToDineIn: boolean;
  appliesToTakeaway: boolean;
  appliesToDelivery: boolean;
}): CustomFieldAppliesTo {
  if (f.appliesToDineIn && f.appliesToTakeaway && f.appliesToDelivery) return "all";
  if (f.appliesToDineIn && !f.appliesToTakeaway && !f.appliesToDelivery) return "dine_in";
  if (!f.appliesToDineIn && f.appliesToTakeaway && !f.appliesToDelivery) return "takeaway";
  if (!f.appliesToDineIn && !f.appliesToTakeaway && f.appliesToDelivery) return "delivery";
  return "all";
}

function serializeField(f: {
  id: string;
  fieldName: string;
  fieldType: OutletCustomFieldType;
  options: Prisma.JsonValue | null;
  isRequired: boolean;
  appliesToDineIn: boolean;
  appliesToTakeaway: boolean;
  appliesToDelivery: boolean;
  isActive: boolean;
}) {
  return {
    id: f.id,
    fieldName: f.fieldName,
    fieldType: f.fieldType,
    options: f.options,
    isRequired: f.isRequired,
    appliesTo: toAppliesToApi(f),
    isActive: f.isActive,
  };
}

export async function listOutletCustomFields(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const rows = await app.prisma.outletCustomField.findMany({
    where: { outletId },
    orderBy: { fieldName: "asc" },
  });
  return rows.map(serializeField);
}

export async function createOutletCustomField(
  app: FastifyInstance,
  user: JwtUser,
  body: {
    fieldName: string;
    fieldType: OutletCustomFieldType;
    options?: unknown;
    isRequired: boolean;
    appliesTo: CustomFieldAppliesTo;
  },
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  if (body.fieldType === "select") {
    if (!Array.isArray(body.options) || body.options.length === 0) {
      throw new ValidationError("options must be a non-empty array when fieldType is select.");
    }
  }

  const flags = appliesToFlags(body.appliesTo);
  const f = await app.prisma.outletCustomField.create({
    data: {
      outletId,
      fieldName: body.fieldName.trim(),
      fieldType: body.fieldType,
      options: body.fieldType === "select" ? (body.options as Prisma.InputJsonValue) : Prisma.DbNull,
      isRequired: body.isRequired,
      ...flags,
    },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "custom_field_created",
    entityId: f.id,
    metadata: { outletId, fieldName: f.fieldName },
  });

  return serializeField(f);
}

export async function updateOutletCustomField(
  app: FastifyInstance,
  user: JwtUser,
  fieldId: string,
  body: Partial<{
    fieldName: string;
    fieldType: OutletCustomFieldType;
    options: unknown;
    isRequired: boolean;
    appliesTo: CustomFieldAppliesTo;
    isActive: boolean;
  }>,
) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const existing = await app.prisma.outletCustomField.findFirst({
    where: { id: fieldId, outletId },
  });
  if (!existing) throw new NotFoundError("Custom field not found");

  const nextType = body.fieldType ?? existing.fieldType;
  if (nextType === "select") {
    const opts = body.options ?? existing.options;
    if (!Array.isArray(opts) || opts.length === 0) {
      throw new ValidationError("options must be a non-empty array when fieldType is select.");
    }
  }

  const flags = body.appliesTo !== undefined ? appliesToFlags(body.appliesTo) : {};

  const nextOptions =
    nextType === "select"
      ? ((body.options ?? existing.options) as Prisma.InputJsonValue)
      : Prisma.DbNull;

  const f = await app.prisma.outletCustomField.update({
    where: { id: fieldId },
    data: {
      ...(body.fieldName !== undefined ? { fieldName: body.fieldName.trim() } : {}),
      ...(body.fieldType !== undefined ? { fieldType: body.fieldType } : {}),
      ...(body.fieldType !== undefined || body.options !== undefined ? { options: nextOptions } : {}),
      ...(body.isRequired !== undefined ? { isRequired: body.isRequired } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      ...flags,
    },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "custom_field_updated",
    entityId: f.id,
    metadata: { outletId, patch: body },
  });

  return serializeField(f);
}

export async function softDeleteOutletCustomField(app: FastifyInstance, user: JwtUser, fieldId: string) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const existing = await app.prisma.outletCustomField.findFirst({
    where: { id: fieldId, outletId },
  });
  if (!existing) throw new NotFoundError("Custom field not found");

  const f = await app.prisma.outletCustomField.update({
    where: { id: fieldId },
    data: { isActive: false },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "custom_field_deleted",
    entityId: f.id,
    metadata: { outletId },
  });

  return serializeField(f);
}

function selectValueAllowed(field: { options: Prisma.JsonValue | null }, v: string): boolean {
  if (!Array.isArray(field.options)) return false;
  return field.options.some((x) => x === v);
}

function valuePresent(
  v: unknown,
  fieldType: OutletCustomFieldType,
  field: { options: Prisma.JsonValue | null },
): boolean {
  if (v === undefined || v === null) return false;
  if (fieldType === "text") return String(v).trim().length > 0;
  if (fieldType === "number") return typeof v === "number" && !Number.isNaN(v);
  if (fieldType === "boolean") return typeof v === "boolean";
  if (fieldType === "select") {
    return typeof v === "string" && v.length > 0 && selectValueAllowed(field, v);
  }
  return false;
}

/** Validates keys and required fields for order create; returns JSON for persistence. */
export async function validateAndNormalizeOrderCustomFieldValues(
  prisma: FastifyInstance["prisma"],
  outletId: string,
  serviceMode: "dine_in" | "takeaway" | "delivery",
  values: Record<string, unknown> | undefined,
): Promise<Prisma.InputJsonValue | typeof Prisma.JsonNull> {
  const fields = await prisma.outletCustomField.findMany({
    where: { outletId, isActive: true },
  });

  const applies = (f: (typeof fields)[0]) => {
    if (serviceMode === "dine_in") return f.appliesToDineIn;
    if (serviceMode === "takeaway") return f.appliesToTakeaway;
    return f.appliesToDelivery;
  };

  const input = { ...(values ?? {}) };
  const allowed = new Set(fields.map((f) => f.id));
  for (const k of Object.keys(input)) {
    if (!allowed.has(k)) {
      throw new ValidationError(`Unknown custom field id: ${k}`);
    }
  }

  for (const f of fields.filter(applies)) {
    const v = input[f.id];
    if (f.isRequired) {
      if (!valuePresent(v, f.fieldType, f)) {
        throw new ValidationError(`Required custom field "${f.fieldName}" is missing or invalid.`);
      }
      continue;
    }
    if (v === undefined || v === null) continue;
    if (f.fieldType === "number" && typeof v === "number" && Number.isNaN(v)) {
      throw new ValidationError(`Custom field "${f.fieldName}" must be a valid number.`);
    }
    if (!valuePresent(v, f.fieldType, f)) {
      throw new ValidationError(`Custom field "${f.fieldName}" has an invalid value.`);
    }
  }

  if (Object.keys(input).length === 0) return Prisma.JsonNull;
  return input as Prisma.InputJsonValue;
}
