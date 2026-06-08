import bcrypt from "bcryptjs";
import type { FastifyInstance, JwtUser } from "fastify";
import type { StaffRole } from "@prisma/client";
import { ConflictError, ForbiddenError, NotFoundError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";

const CREATABLE_BY_MANAGER: StaffRole[] = ["cashier", "waiter", "kitchen_staff"];

export async function listStaff(app: FastifyInstance, user: JwtUser) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const items = await app.prisma.staff.findMany({
    where: { outletId: user.outlet_id, merchantId: user.merchant_id },
    select: {
      id: true,
      fullName: true,
      role: true,
      email: true,
      phone: true,
      isActive: true,
      pin: true,
      commissionType: true,
      commissionValue: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const ids = items.map((s) => s.id);
  const lastOpen =
    ids.length === 0
      ? new Map<string, Date>()
      : (
          await app.prisma.shift.groupBy({
            by: ["staffId"],
            where: {
              outletId: user.outlet_id,
              staffId: { in: ids },
              isActive: true,
            },
            _max: { openedAt: true },
          })
        ).reduce<Map<string, Date>>((m, row) => {
          if (row._max.openedAt) m.set(row.staffId, row._max.openedAt);
          return m;
        }, new Map());

  const openClockByStaff =
    ids.length === 0
      ? new Map<string, Date>()
      : (
          await app.prisma.staffTimeClock.findMany({
            where: { outletId: user.outlet_id, staffId: { in: ids }, clockOutAt: null },
            select: { staffId: true, clockInAt: true },
          })
        ).reduce<Map<string, Date>>((m, row) => {
          m.set(row.staffId, row.clockInAt);
          return m;
        }, new Map());

  const lastClockInByStaff =
    ids.length === 0
      ? new Map<string, Date>()
      : (
          await app.prisma.staffTimeClock.groupBy({
            by: ["staffId"],
            where: { outletId: user.outlet_id, staffId: { in: ids } },
            _max: { clockInAt: true },
          })
        ).reduce<Map<string, Date>>((m, row) => {
          if (row._max.clockInAt) m.set(row.staffId, row._max.clockInAt);
          return m;
        }, new Map());

  return items.map((item) => ({
    id: item.id,
    fullName: item.fullName,
    role: item.role,
    email: item.email,
    phone: item.phone,
    isActive: item.isActive,
    hasPin: Boolean(item.pin),
    commission_type: item.commissionType,
    commission_value: item.commissionValue != null ? Number(item.commissionValue) : null,
    last_shift_opened_at: lastOpen.get(item.id)?.toISOString() ?? null,
    clocked_in_since: openClockByStaff.get(item.id)?.toISOString() ?? null,
    last_clock_in_at: lastClockInByStaff.get(item.id)?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));
}

export async function getStaffDetail(app: FastifyInstance, user: JwtUser, id: string) {
  const staff = await app.prisma.staff.findFirst({
    where: { id, merchantId: user.merchant_id },
    select: {
      id: true,
      fullName: true,
      role: true,
      email: true,
      phone: true,
      isActive: true,
      commissionType: true,
      commissionValue: true,
      outletId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!staff) throw new NotFoundError("Staff not found");
  if (user.outlet_id && staff.outletId && staff.outletId !== user.outlet_id) {
    throw new ForbiddenError("Staff not in current outlet");
  }

  const shifts = await app.prisma.shift.findMany({
    where: { staffId: id },
    orderBy: { openedAt: "desc" },
    take: 10,
    include: { register: { select: { name: true } } },
  });

  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);

  const monthOrders = await app.prisma.order.findMany({
    where: {
      staffId: id,
      isActive: true,
      status: { not: "cancelled" },
      createdAt: { gte: start },
    },
    select: { grandTotal: true },
  });

  const ordersHandled = monthOrders.length;
  const salesTotal = monthOrders.reduce((s, o) => s + Number(o.grandTotal), 0);

  return {
    profile: {
      id: staff.id,
      full_name: staff.fullName,
      role: staff.role,
      email: staff.email,
      phone: staff.phone,
      is_active: staff.isActive,
      commission_type: staff.commissionType,
      commission_value: staff.commissionValue != null ? Number(staff.commissionValue) : null,
      outlet_id: staff.outletId,
      created_at: staff.createdAt.toISOString(),
      updated_at: staff.updatedAt.toISOString(),
    },
    recent_shifts: shifts.map((sh) => ({
      id: sh.id,
      register_name: sh.register.name,
      status: sh.status,
      opened_at: sh.openedAt.toISOString(),
      closed_at: sh.closedAt?.toISOString() ?? null,
      opening_float: Number(sh.openingCash),
      closing_float: sh.closingCash != null ? Number(sh.closingCash) : null,
    })),
    current_month: {
      orders_handled: ordersHandled,
      sales_total: salesTotal,
    },
  };
}

export async function createStaff(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    full_name: string;
    email?: string;
    phone?: string;
    pin?: string;
    role: StaffRole;
    commission_type?: string;
    commission_value?: number;
  },
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  if (input.role === "owner") throw new ForbiddenError("Cannot create owner via this endpoint");

  if (input.role === "manager" && user.role !== "owner") {
    throw new ForbiddenError("Only owner can create a manager");
  }

  if (CREATABLE_BY_MANAGER.includes(input.role)) {
    if (!["owner", "manager"].includes(user.role)) {
      throw new ForbiddenError("Only owner or manager can create this role");
    }
  }

  if (input.email) {
    const dup = await app.prisma.staff.findFirst({
      where: { merchantId: user.merchant_id, email: input.email, isActive: true },
    });
    if (dup) throw new ConflictError("Email already in use for this merchant");
  }

  const pinHash = input.pin ? await bcrypt.hash(input.pin, 12) : null;
  const staff = await app.prisma.staff.create({
    data: {
      merchantId: user.merchant_id,
      outletId: user.outlet_id,
      fullName: input.full_name,
      email: input.email,
      phone: input.phone,
      pin: pinHash,
      role: input.role,
      commissionType: input.commission_type,
      commissionValue: input.commission_value ?? null,
    },
    select: {
      id: true,
      fullName: true,
      role: true,
      email: true,
      phone: true,
      isActive: true,
      commissionType: true,
      commissionValue: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "staff",
    action: "staff_created",
    entityId: staff.id,
  });
  return {
    ...staff,
    commission_value: staff.commissionValue != null ? Number(staff.commissionValue) : null,
    createdAt: staff.createdAt.toISOString(),
    updatedAt: staff.updatedAt.toISOString(),
  };
}

export async function updateStaff(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  input: {
    full_name?: string;
    email?: string;
    phone?: string;
    pin?: string;
    role?: StaffRole;
    commission_type?: string;
    commission_value?: number;
  },
) {
  const existing = await app.prisma.staff.findFirst({
    where: { id, merchantId: user.merchant_id },
  });
  if (!existing || !existing.isActive) throw new NotFoundError("Staff not found");

  if (input.pin !== undefined && user.role !== "owner" && user.role !== "manager") {
    throw new ForbiddenError("Only owner or manager may change PIN");
  }

  if (input.role !== undefined && input.role !== existing.role) {
    const touchesManager = input.role === "manager" || existing.role === "manager";
    if (touchesManager && user.role !== "owner") {
      throw new ForbiddenError("Only owner may change manager role assignments");
    }
    if (input.role === "owner") throw new ForbiddenError("Cannot assign owner role");
  }

  if (input.email !== undefined && input.email !== existing.email && input.email) {
    const dup = await app.prisma.staff.findFirst({
      where: { merchantId: user.merchant_id, email: input.email, isActive: true, id: { not: id } },
    });
    if (dup) throw new ConflictError("Email already in use for this merchant");
  }

  const updateData: Record<string, unknown> = {};
  if (input.full_name !== undefined) updateData.fullName = input.full_name;
  if (input.email !== undefined) updateData.email = input.email || null;
  if (input.phone !== undefined) updateData.phone = input.phone;
  if (input.pin !== undefined) updateData.pin = await bcrypt.hash(input.pin, 12);
  if (input.role !== undefined) updateData.role = input.role;
  if (input.commission_type !== undefined) updateData.commissionType = input.commission_type;
  if (input.commission_value !== undefined) updateData.commissionValue = input.commission_value;

  const updated = await app.prisma.staff.update({
    where: { id },
    data: updateData,
    select: {
      id: true,
      fullName: true,
      role: true,
      email: true,
      phone: true,
      isActive: true,
      commissionType: true,
      commissionValue: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (input.role !== undefined && input.role !== existing.role) {
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "staff",
      action: "staff_role_changed",
      entityId: id,
      metadata: { before_value: existing.role, after_value: input.role },
    });
  }

  return {
    ...updated,
    commission_value: updated.commissionValue != null ? Number(updated.commissionValue) : null,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function deleteStaff(app: FastifyInstance, user: JwtUser, id: string) {
  const existing = await app.prisma.staff.findFirst({
    where: { id, merchantId: user.merchant_id },
  });
  if (!existing) throw new NotFoundError("Staff not found");

  const open = await app.prisma.shift.findFirst({
    where: { staffId: id, status: "open", isActive: true },
  });
  if (open) throw new ConflictError("Cannot deactivate staff with an open shift");

  await app.prisma.staff.update({ where: { id }, data: { isActive: false } });
  return { success: true };
}
