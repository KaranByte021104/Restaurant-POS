import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { invalidateOutletCache } from "./outlet-cache.service";

export async function listRegisters(app: FastifyInstance, user: JwtUser) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const registers = await app.prisma.register.findMany({
    where: { outletId: user.outlet_id, isActive: true },
    orderBy: { name: "asc" },
  });

  const openShifts = await app.prisma.shift.findMany({
    where: {
      registerId: { in: registers.map((r) => r.id) },
      status: "open",
      isActive: true,
    },
    include: { staff: { select: { fullName: true } } },
  });
  const openByReg = new Map(openShifts.map((s) => [s.registerId, s]));

  return registers.map((r) => {
    const shift = openByReg.get(r.id);
    return {
      id: r.id,
      name: r.name,
      serial_number: r.serialNumber,
      is_active: r.isActive,
      shift_open: Boolean(shift),
      opened_by_staff_name: shift?.staff.fullName ?? null,
      opening_float: shift ? Number(shift.openingCash) : null,
    };
  });
}

export async function createRegister(app: FastifyInstance, user: JwtUser, register_name: string) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const reg = await app.prisma.register.create({
    data: {
      outletId: user.outlet_id,
      name: register_name,
    },
  });
  await invalidateOutletCache(app, user.outlet_id);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "registers",
    action: "register_created",
    entityId: reg.id,
    metadata: { name: reg.name, outlet_id: user.outlet_id },
  });

  return { id: reg.id, name: reg.name };
}

export async function updateRegister(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  input: { register_name?: string; is_active?: boolean },
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const existing = await app.prisma.register.findFirst({
    where: { id, outletId: user.outlet_id, isActive: true },
  });
  if (!existing) throw new NotFoundError("Register not found");

  if (input.is_active === false) {
    const open = await app.prisma.shift.findFirst({
      where: { registerId: id, status: "open", isActive: true },
    });
    if (open) throw new ConflictError("Cannot deactivate register with an open shift");
  }

  if (input.register_name === undefined && input.is_active === undefined) {
    return { id: existing.id, name: existing.name, is_active: existing.isActive };
  }

  const updated = await app.prisma.register.update({
    where: { id },
    data: {
      ...(input.register_name !== undefined ? { name: input.register_name } : {}),
      ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
    },
  });
  await invalidateOutletCache(app, user.outlet_id);

  return { id: updated.id, name: updated.name, is_active: updated.isActive };
}

export async function softDeleteRegister(app: FastifyInstance, user: JwtUser, id: string) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const existing = await app.prisma.register.findFirst({
    where: { id, outletId: user.outlet_id, isActive: true },
  });
  if (!existing) throw new NotFoundError("Register not found");

  const open = await app.prisma.shift.findFirst({
    where: { registerId: id, status: "open", isActive: true },
  });
  if (open) throw new ConflictError("Cannot delete register with an open shift");

  await app.prisma.register.update({ where: { id }, data: { isActive: false } });
  await invalidateOutletCache(app, user.outlet_id);

  return { success: true };
}

export async function getRegisterDetail(app: FastifyInstance, user: JwtUser, registerId: string) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const reg = await app.prisma.register.findFirst({
    where: { id: registerId, outletId: user.outlet_id, isActive: true },
  });
  if (!reg) throw new NotFoundError("Register not found");

  const shifts = await app.prisma.shift.findMany({
    where: { registerId, isActive: true },
    orderBy: { openedAt: "desc" },
    take: 10,
    select: {
      id: true,
      status: true,
      openedAt: true,
      closedAt: true,
      openingCash: true,
      closingCash: true,
      summary: true,
      staff: { select: { fullName: true } },
    },
  });

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));

  const agg = await app.prisma.order.aggregate({
    where: {
      registerId,
      outletId: user.outlet_id,
      isActive: true,
      createdAt: { gte: monthStart },
      status: { in: ["billed", "completed"] },
    },
    _count: { _all: true },
    _sum: { grandTotal: true },
  });

  return {
    register: {
      id: reg.id,
      name: reg.name,
      serial_number: reg.serialNumber,
      device_identifier: reg.deviceIdentifier,
      is_active: reg.isActive,
    },
    recent_shifts: shifts.map((s) => {
      const summ = s.summary as { sales_total?: number; cash_variance?: number } | null;
      return {
        id: s.id,
        status: s.status,
        opened_at: s.openedAt.toISOString(),
        closed_at: s.closedAt?.toISOString() ?? null,
        staff_name: s.staff.fullName,
        opening_float: Number(s.openingCash),
        closing_float: s.closingCash != null ? Number(s.closingCash) : null,
        variance: typeof summ?.cash_variance === "number" ? summ.cash_variance : null,
        sales_total: typeof summ?.sales_total === "number" ? summ.sales_total : null,
      };
    }),
    current_month_summary: {
      orders_processed: agg._count._all,
      total_sales: Number(agg._sum.grandTotal ?? 0),
    },
  };
}

export async function assignRegisterDevice(
  app: FastifyInstance,
  user: JwtUser,
  registerId: string,
  deviceIdentifier: string,
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const existing = await app.prisma.register.findFirst({
    where: { id: registerId, outletId: user.outlet_id, isActive: true },
  });
  if (!existing) throw new NotFoundError("Register not found");

  const trimmed = deviceIdentifier.trim();
  if (!trimmed) throw new ValidationError("deviceIdentifier is required.");

  await app.prisma.register.update({
    where: { id: registerId },
    data: { deviceIdentifier: trimmed },
  });
  await invalidateOutletCache(app, user.outlet_id);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "registers",
    action: "register_device_assigned",
    entityId: registerId,
    metadata: { outlet_id: user.outlet_id },
  });

  return { success: true, device_identifier: trimmed };
}
