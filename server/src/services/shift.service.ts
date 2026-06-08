// Updated Sprint 15 — this module does not read `OutletPreferences`; no `getOutletPreferences` usage.
import type { Prisma } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ForbiddenError, ConflictError, NotFoundError } from "../utils/errors.js";
import type { ShiftSummaryStored } from "@pos/shared";
import { getIo } from "../plugins/socket.js";
import { writeAuditLog } from "./audit.service";
import { notifyOwnerDashboardShift } from "./owner-dashboard-hooks.service.js";
import { ensureOwnerStaffForOutlet } from "./owner-staff.service";
import { enqueueShiftReportPdfJob } from "../jobs/shift-report-pdf.job.js";

async function resolveActorStaffId(app: FastifyInstance, user: JwtUser): Promise<string | null> {
  if (user.staff_id) return user.staff_id;
  if (user.role === "owner" && user.outlet_id) {
    const row = await ensureOwnerStaffForOutlet(app.prisma, user.merchant_id, user.outlet_id);
    return row.id;
  }
  return null;
}

export async function openShift(
  app: FastifyInstance,
  user: JwtUser,
  input: { register_id: string; opening_float: number },
) {
  const staffId = await resolveActorStaffId(app, user);
  if (!user.outlet_id || !staffId) throw new ForbiddenError("Outlet or staff context required");

  const register = await app.prisma.register.findFirst({
    where: { id: input.register_id, outletId: user.outlet_id, isActive: true },
  });
  if (!register) throw new NotFoundError("Register not found");

  const staff = await app.prisma.staff.findFirst({ where: { id: staffId } });

  const existingOpen = await app.prisma.shift.findFirst({
    where: { registerId: input.register_id, status: "open", isActive: true },
    select: { id: true },
  });
  if (existingOpen) throw new ConflictError("A shift is already open for this register");

  const shift = await app.prisma.shift.create({
    data: {
      outletId: user.outlet_id,
      registerId: input.register_id,
      staffId,
      status: "open",
      openingCash: input.opening_float,
    },
  });

  try {
    getIo()
      .to(`outlet:${user.outlet_id}`)
      .emit("SHIFT_OPENED", {
        shift_id: shift.id,
        register_name: register.name,
        staff_name: staff?.fullName ?? null,
      });
  } catch {
    /* socket not ready */
  }

  void notifyOwnerDashboardShift(app, user.merchant_id, user.outlet_id, "SHIFT_OPENED");

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "shifts",
    action: "shift_opened",
    entityId: shift.id,
  });

  return serializeShift(shift);
}

export async function closeShift(
  app: FastifyInstance,
  user: JwtUser,
  input: { register_id: string; closing_float: number; notes?: string },
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");
  const actorStaffId = (await resolveActorStaffId(app, user)) ?? user.staff_id;

  const active = await app.prisma.shift.findFirst({
    where: { registerId: input.register_id, status: "open", isActive: true },
  });
  if (!active) throw new NotFoundError("No active shift found");

  const closedAt = new Date();
  const financial = await computeShiftFinancialSummary(app, {
    outletId: active.outletId,
    openedAt: active.openedAt,
    closedAt,
  });
  const cashVariance = Number(input.closing_float) - Number(active.openingCash);

  const summary: ShiftSummaryStored = {
    ...financial,
    cash_variance: cashVariance,
    notes: input.notes ?? null,
  };

  const closed = await app.prisma.shift.update({
    where: { id: active.id },
    data: {
      status: "closed",
      closedAt,
      closingCash: input.closing_float,
      summary: summary as unknown as Prisma.InputJsonValue,
    },
  });

  try {
    getIo().to(`outlet:${user.outlet_id}`).emit("SHIFT_CLOSED", {
      shift_id: closed.id,
      summary,
    });
  } catch {
    /* socket not ready */
  }

  void notifyOwnerDashboardShift(app, user.merchant_id, user.outlet_id, "SHIFT_CLOSED");

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: actorStaffId,
    module: "shifts",
    action: "shift_closed",
    entityId: closed.id,
    metadata: { summary },
  });

  if (user.outlet_id) {
    void enqueueShiftReportPdfJob(app, { shiftId: closed.id, outletId: user.outlet_id });
  }

  return serializeShift(closed);
}

async function computeShiftFinancialSummary(
  app: FastifyInstance,
  range: { outletId: string; openedAt: Date; closedAt: Date },
): Promise<Omit<ShiftSummaryStored, "cash_variance" | "notes">> {
  const orders = await app.prisma.order.findMany({
    where: {
      outletId: range.outletId,
      isActive: true,
      status: { not: "cancelled" },
      createdAt: { gte: range.openedAt, lte: range.closedAt },
    },
    include: {
      payments: { where: { status: "paid", isActive: true } },
    },
  });

  let salesTotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  const byMethod = {
    cash: new Set<string>(),
    card: new Set<string>(),
    upi: new Set<string>(),
    wallet: new Set<string>(),
  };

  for (const o of orders) {
    salesTotal += Number(o.grandTotal);
    discountTotal += Number(o.discountTotal);
    taxTotal += Number(o.taxTotal);
    for (const p of o.payments) {
      if (p.method === "cash") byMethod.cash.add(o.id);
      else if (p.method === "card") byMethod.card.add(o.id);
      else if (p.method === "upi") byMethod.upi.add(o.id);
      else if (p.method === "wallet") byMethod.wallet.add(o.id);
    }
  }

  return {
    cash_orders: byMethod.cash.size,
    card_orders: byMethod.card.size,
    upi_orders: byMethod.upi.size,
    wallet_orders: byMethod.wallet.size,
    sales_total: salesTotal,
    discount_total: discountTotal,
    tax_total: taxTotal,
    order_count: orders.length,
  };
}

export async function currentShift(app: FastifyInstance, user: JwtUser) {
  const include = {
    staff: { select: { fullName: true } },
    register: { select: { name: true } },
  } as const;

  if (user.register_id) {
    const active = await app.prisma.shift.findFirst({
      where: { registerId: user.register_id, status: "open", isActive: true },
      include,
    });
    if (!active) return null;
    return {
      ...serializeShift(active),
      staff_name: active.staff?.fullName ?? null,
      register_name: active.register?.name ?? null,
    };
  }

  if (user.outlet_id) {
    const active = await app.prisma.shift.findFirst({
      where: { outletId: user.outlet_id, status: "open", isActive: true },
      orderBy: { openedAt: "desc" },
      include,
    });
    if (!active) return null;
    return {
      ...serializeShift(active),
      staff_name: active.staff?.fullName ?? null,
      register_name: active.register?.name ?? null,
    };
  }

  return null;
}

export async function listShiftHistory(
  app: FastifyInstance,
  user: JwtUser,
  query: {
    register_id?: string;
    staff_id?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  },
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.page_size ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.ShiftWhereInput = {
    outletId: user.outlet_id,
    isActive: true,
  };
  if (query.register_id) where.registerId = query.register_id;
  if (query.staff_id) where.staffId = query.staff_id;
  if (query.date_from || query.date_to) {
    where.openedAt = {};
    if (query.date_from) where.openedAt.gte = new Date(query.date_from);
    if (query.date_to) where.openedAt.lte = new Date(query.date_to);
  }

  const [total, rows] = await Promise.all([
    app.prisma.shift.count({ where }),
    app.prisma.shift.findMany({
      where,
      orderBy: { openedAt: "desc" },
      skip,
      take: pageSize,
      include: {
        staff: { select: { fullName: true } },
        register: { select: { name: true } },
      },
    }),
  ]);

  return {
    page,
    page_size: pageSize,
    total,
    items: rows.map((s) => {
      const sum = s.summary as ShiftSummaryStored | null;
      return {
        id: s.id,
        staff_name: s.staff.fullName,
        register_name: s.register.name,
        status: s.status,
        opening_float: Number(s.openingCash),
        closing_float: s.closingCash != null ? Number(s.closingCash) : null,
        cash_variance: sum?.cash_variance ?? null,
        order_count: sum?.order_count ?? null,
        opened_at: s.openedAt.toISOString(),
        closed_at: s.closedAt?.toISOString() ?? null,
      };
    }),
  };
}

export async function getShiftSummaryById(app: FastifyInstance, user: JwtUser, shiftId: string) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const shift = await app.prisma.shift.findFirst({
    where: {
      id: shiftId,
      outletId: user.outlet_id,
      status: "closed",
      isActive: true,
    },
  });
  if (!shift) throw new NotFoundError("Shift not found or not closed");

  return (shift.summary as ShiftSummaryStored) ?? null;
}

function serializeShift(s: {
  id: string;
  outletId: string;
  registerId: string;
  staffId: string;
  status: string;
  openedAt: Date;
  closedAt: Date | null;
  openingCash: unknown;
  closingCash: unknown | null;
  summary: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: s.id,
    outlet_id: s.outletId,
    register_id: s.registerId,
    staff_id: s.staffId,
    status: s.status,
    opened_at: s.openedAt.toISOString(),
    closed_at: s.closedAt?.toISOString() ?? null,
    opening_float: Number(s.openingCash),
    closing_float: s.closingCash != null ? Number(s.closingCash) : null,
    summary: s.summary,
    created_at: s.createdAt.toISOString(),
    updated_at: s.updatedAt.toISOString(),
  };
}
