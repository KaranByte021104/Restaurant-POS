import type { FastifyInstance, JwtUser } from "fastify";
import bcrypt from "bcryptjs";
import type { OutletPreferences } from "@prisma/client";
import { ConflictError, ForbiddenError, NotFoundError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { ensureInvoiceSequence } from "./invoice-sequence.service";
import { ensurePoSequence } from "./po-sequence.service";
import { syncExpiryAlertScheduleForOutlet } from "../jobs/expiry-alerts.job";
import { syncPromoRuleExpiryScheduleForOutlet } from "../jobs/promo-rule-expiry.job";
import { invalidateOutletCache } from "./outlet-cache.service";

const NON_TERMINAL_ORDER_STATUSES = [
  "pending",
  "accepted",
  "created",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
  "billed",
] as const;

export async function listOutlets(app: FastifyInstance, user: JwtUser) {
  const outlets = await app.prisma.outlet.findMany({
    where: { merchantId: user.merchant_id, isActive: true },
    orderBy: { name: "asc" },
  });
  const ids = outlets.map((o) => o.id);
  if (ids.length === 0) return [];

  const [regGroups, openShifts] = await Promise.all([
    app.prisma.register.groupBy({
      by: ["outletId"],
      where: { outletId: { in: ids }, isActive: true },
      _count: { _all: true },
    }),
    app.prisma.shift.findMany({
      where: { outletId: { in: ids }, status: "open", isActive: true },
      select: { outletId: true },
    }),
  ]);

  const regCount = new Map(regGroups.map((g) => [g.outletId, g._count._all]));
  const openSet = new Set(openShifts.map((s) => s.outletId));

  return outlets.map((o) => ({
    id: o.id,
    name: o.name,
    code: o.code,
    timezone: o.timezone,
    currency: o.currency,
    gstin: o.gstin,
    phone: o.phone,
    address_line1: o.addressLine1,
    address_line2: o.addressLine2,
    city: o.city,
    state: o.state,
    postal_code: o.postalCode,
    country: o.country,
    active_register_count: regCount.get(o.id) ?? 0,
    has_open_shift: openSet.has(o.id),
    created_at: o.createdAt.toISOString(),
    updated_at: o.updatedAt.toISOString(),
  }));
}

export async function createOutlet(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    name: string;
    code?: string;
    timezone: string;
    currency?: string;
    gstin?: string;
    phone?: string;
    address_line1?: string;
    address_line2?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
  },
) {
  const code = input.code?.trim() || `OUT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const existingCode = await app.prisma.outlet.findUnique({ where: { code } });
  if (existingCode) throw new ConflictError("Outlet code already in use");

  const outlet = await app.prisma.$transaction(async (tx) => {
    const o = await tx.outlet.create({
      data: {
        merchantId: user.merchant_id,
        name: input.name,
        code,
        timezone: input.timezone,
        currency: input.currency ?? "INR",
        gstin: input.gstin ?? null,
        phone: input.phone ?? null,
        addressLine1: input.address_line1 ?? null,
        addressLine2: input.address_line2 ?? null,
        city: input.city ?? null,
        state: input.state ?? null,
        postalCode: input.postal_code ?? null,
        country: input.country ?? null,
      },
    });
    await tx.outletPreferences.create({
      data: {
        outletId: o.id,
        activeDays: [1, 2, 3, 4, 5, 6, 7],
      },
    });
    /**
     * Per-outlet PostgreSQL sequences (not managed by Prisma):
     * - `invoice_seq_<outlet>` — gap-free GST invoice numbers (Sprint 7).
     * - `po_seq_<outlet>` — purchase order numbers PO-YYYYMM-##### (Sprint 11).
     */
    await ensureInvoiceSequence(tx, o.id);
    await ensurePoSequence(tx, o.id);
    await tx.register.create({
      data: { outletId: o.id, name: "Counter 1" },
    });
    return o;
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "outlets",
    action: "outlet_created",
    entityId: outlet.id,
    metadata: { name: outlet.name, code: outlet.code },
  });

  await syncExpiryAlertScheduleForOutlet(app, outlet.id, outlet.timezone);
  await syncPromoRuleExpiryScheduleForOutlet(app, outlet.id, outlet.timezone);

  return { id: outlet.id, code: outlet.code };
}

export async function getOutletById(app: FastifyInstance, user: JwtUser, id: string) {
  const outlet = await app.prisma.outlet.findFirst({
    where: { id, merchantId: user.merchant_id, isActive: true },
    include: {
      preferences: true,
      registers: { where: { isActive: true }, orderBy: { name: "asc" } },
      operatingHours: { where: { isActive: true }, orderBy: { dayOfWeek: "asc" } },
    },
  });
  if (!outlet) throw new NotFoundError("Outlet not found");

  return {
    ...serializeOutlet(outlet),
    preferences: serializeOutletPreferences(outlet.preferences),
    registers: outlet.registers.map((r) => ({
      id: r.id,
      name: r.name,
      serial_number: r.serialNumber,
      is_active: r.isActive,
    })),
    operating_hours: outlet.operatingHours.map((h) => ({
      id: h.id,
      day_of_week: h.dayOfWeek,
      open_time: h.openTime,
      close_time: h.closeTime,
      is_closed: h.isClosed,
    })),
  };
}

/** Strip secret hash; clients only need to know if a kitchen PIN is configured. */
function serializeOutletPreferences(p: OutletPreferences | null) {
  if (!p) return null;
  const { kitchenPin: _hash, ...rest } = p;
  return {
    ...rest,
    kitchen_pin_configured: Boolean(_hash),
  };
}

function serializeOutlet(o: {
  id: string;
  name: string;
  code: string;
  timezone: string;
  currency: string;
  gstin: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: o.id,
    name: o.name,
    code: o.code,
    timezone: o.timezone,
    currency: o.currency,
    gstin: o.gstin,
    phone: o.phone,
    address_line1: o.addressLine1,
    address_line2: o.addressLine2,
    city: o.city,
    state: o.state,
    postal_code: o.postalCode,
    country: o.country,
    created_at: o.createdAt.toISOString(),
    updated_at: o.updatedAt.toISOString(),
  };
}

export async function updateOutlet(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  input: Record<string, unknown>,
) {
  const existing = await app.prisma.outlet.findFirst({
    where: { id, merchantId: user.merchant_id, isActive: true },
  });
  if (!existing) throw new NotFoundError("Outlet not found");

  const restricted = ["gstin", "currency"] as const;
  for (const k of restricted) {
    if (input[k] !== undefined && user.role !== "owner") {
      throw new ForbiddenError("Only owner may update GSTIN or currency");
    }
  }

  const kitchenPinRaw = input.kitchen_pin;
  const hasKitchenPinUpdate = kitchenPinRaw !== undefined;

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};

  const map: Record<string, keyof typeof existing> = {
    name: "name",
    timezone: "timezone",
    currency: "currency",
    gstin: "gstin",
    phone: "phone",
    address_line1: "addressLine1",
    address_line2: "addressLine2",
    city: "city",
    state: "state",
    postal_code: "postalCode",
    country: "country",
  };

  const data: Record<string, unknown> = {};
  for (const [apiKey, col] of Object.entries(map)) {
    if (input[apiKey] !== undefined) {
      before[apiKey] = existing[col];
      after[apiKey] = input[apiKey];
      data[col] = input[apiKey];
    }
  }

  const hasOutletFieldUpdates = Object.keys(data).length > 0;
  if (!hasOutletFieldUpdates && !hasKitchenPinUpdate) {
    return serializeOutlet(existing);
  }

  await app.prisma.$transaction(async (tx) => {
    if (hasOutletFieldUpdates) {
      await tx.outlet.update({
        where: { id },
        data: data as object,
      });
    }
    if (hasKitchenPinUpdate) {
      const raw = kitchenPinRaw as string;
      const nextHash = raw === "" ? null : await bcrypt.hash(raw, 10);
      await tx.outletPreferences.upsert({
        where: { outletId: id },
        update: { kitchenPin: nextHash },
        create: {
          outletId: id,
          kitchenPin: nextHash,
          activeDays: [1, 2, 3, 4, 5, 6, 7],
        },
      });
    }
  });

  await invalidateOutletCache(app, id);

  // Updated Sprint 15 — billing/loyalty caches read prefs; timezone affects cutoffs.
  if (input.timezone !== undefined && String(input.timezone) !== existing.timezone) {
    const { invalidateOutletPreferencesCache } = await import("./preferences.service");
    await invalidateOutletPreferencesCache(app, id);
  }

  const kitchenPinChange = hasKitchenPinUpdate
    ? (kitchenPinRaw as string) === ""
      ? "cleared"
      : "updated"
    : undefined;

  if (hasOutletFieldUpdates) {
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "outlets",
      action: "outlet_updated",
      entityId: id,
      metadata: {
        before,
        after,
        ...(kitchenPinChange ? { kitchen_pin_change: kitchenPinChange } : {}),
      },
    });
  } else if (hasKitchenPinUpdate) {
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "outlets",
      action: "outlet_kitchen_pin_updated",
      entityId: id,
      metadata: { kitchen_pin_change: kitchenPinChange },
    });
  }

  const updated = await app.prisma.outlet.findFirst({
    where: { id, merchantId: user.merchant_id, isActive: true },
  });
  if (!updated) throw new NotFoundError("Outlet not found");

  if (input.timezone !== undefined && String(input.timezone) !== existing.timezone) {
    await syncExpiryAlertScheduleForOutlet(app, id, updated.timezone);
    await syncPromoRuleExpiryScheduleForOutlet(app, id, updated.timezone);
  }

  return serializeOutlet(updated);
}

export async function softDeleteOutlet(app: FastifyInstance, user: JwtUser, id: string) {
  const existing = await app.prisma.outlet.findFirst({
    where: { id, merchantId: user.merchant_id, isActive: true },
  });
  if (!existing) throw new NotFoundError("Outlet not found");

  const openShift = await app.prisma.shift.findFirst({
    where: { outletId: id, status: "open", isActive: true },
  });
  if (openShift) throw new ConflictError("Cannot delete outlet while a shift is open");

  const blockingOrder = await app.prisma.order.findFirst({
    where: {
      outletId: id,
      isActive: true,
      status: { in: [...NON_TERMINAL_ORDER_STATUSES] },
    },
  });
  if (blockingOrder) throw new ConflictError("Cannot delete outlet with orders still in progress");

  await app.prisma.outlet.update({ where: { id }, data: { isActive: false } });
  await invalidateOutletCache(app, id);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "outlets",
    action: "outlet_deleted",
    entityId: id,
  });

  return { success: true };
}

export async function getOutletHours(app: FastifyInstance, user: JwtUser, outletId: string) {
  await assertOutletMerchant(app, user, outletId);
  const rows = await app.prisma.outletOperatingHours.findMany({
    where: { outletId, isActive: true },
    orderBy: { dayOfWeek: "asc" },
  });
  return rows.map((h) => ({
    id: h.id,
    day_of_week: h.dayOfWeek,
    open_time: h.openTime,
    close_time: h.closeTime,
    is_closed: h.isClosed,
  }));
}

export async function replaceOutletHours(
  app: FastifyInstance,
  user: JwtUser,
  outletId: string,
  days: Array<{
    day_of_week: number;
    open_time: string;
    close_time: string;
    is_closed: boolean;
  }>,
) {
  await assertOutletMerchant(app, user, outletId);

  const seen = new Set<number>();
  for (const d of days) {
    if (d.day_of_week < 1 || d.day_of_week > 7) throw new ConflictError("day_of_week must be 1–7");
    if (seen.has(d.day_of_week)) throw new ConflictError("Duplicate day_of_week in payload");
    seen.add(d.day_of_week);
  }
  if (days.length !== 7) throw new ConflictError("Exactly 7 days are required");

  await app.prisma.$transaction(async (tx) => {
    await tx.outletOperatingHours.deleteMany({ where: { outletId } });
    await tx.outletOperatingHours.createMany({
      data: days.map((d) => ({
        outletId,
        dayOfWeek: d.day_of_week,
        openTime: d.open_time,
        closeTime: d.close_time,
        isClosed: d.is_closed,
      })),
    });
  });

  await invalidateOutletCache(app, outletId);

  return getOutletHours(app, user, outletId);
}

async function assertOutletMerchant(app: FastifyInstance, user: JwtUser, outletId: string) {
  const o = await app.prisma.outlet.findFirst({
    where: { id: outletId, merchantId: user.merchant_id, isActive: true },
  });
  if (!o) throw new NotFoundError("Outlet not found");
}
