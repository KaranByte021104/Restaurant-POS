import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, ForbiddenError, NotFoundError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { ensureOwnerStaffForOutlet } from "./owner-staff.service";
import { getIo } from "../plugins/socket.js";

async function resolveStaffIdForOutletClock(
  app: FastifyInstance,
  user: JwtUser,
  outletId: string,
): Promise<string> {
  if (user.staff_id) {
    const row = await app.prisma.staff.findFirst({
      where: { id: user.staff_id, merchantId: user.merchant_id, outletId, isActive: true },
      select: { id: true },
    });
    if (row) return row.id;
  }
  if (user.role === "owner") {
    const row = await ensureOwnerStaffForOutlet(app.prisma, user.merchant_id, outletId);
    return row.id;
  }
  throw new ForbiddenError("Staff record required for time clock at this outlet");
}

function emitTimeClock(outletId: string, event: "TIME_CLOCK_IN" | "TIME_CLOCK_OUT", payload: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit(event, payload);
  } catch {
    /* socket not ready */
  }
}

export async function getMyTimeClockStatus(app: FastifyInstance, user: JwtUser, outletId: string) {
  const staffId = await resolveStaffIdForOutletClock(app, user, outletId);

  const open = await app.prisma.staffTimeClock.findFirst({
    where: { outletId, staffId, clockOutAt: null },
    orderBy: { clockInAt: "desc" },
    select: { id: true, clockInAt: true },
  });

  return {
    clocked_in: Boolean(open),
    entry: open ? { id: open.id, clock_in_at: open.clockInAt.toISOString() } : null,
  };
}

export async function clockIn(app: FastifyInstance, user: JwtUser, outletId: string) {
  const staffId = await resolveStaffIdForOutletClock(app, user, outletId);

  const existingOpen = await app.prisma.staffTimeClock.findFirst({
    where: { outletId, staffId, clockOutAt: null },
    select: { id: true },
  });
  if (existingOpen) throw new ConflictError("Already clocked in. Clock out first.");

  const staff = await app.prisma.staff.findFirst({
    where: { id: staffId },
    select: { fullName: true },
  });

  const row = await app.prisma.staffTimeClock.create({
    data: {
      merchantId: user.merchant_id,
      outletId,
      staffId,
    },
    select: { id: true, clockInAt: true },
  });

  emitTimeClock(outletId, "TIME_CLOCK_IN", {
    staff_id: staffId,
    staff_name: staff?.fullName ?? null,
    clock_in_at: row.clockInAt.toISOString(),
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "time_clock",
    action: "clock_in",
    entityId: row.id,
  });

  return { id: row.id, clock_in_at: row.clockInAt.toISOString() };
}

export async function clockOut(app: FastifyInstance, user: JwtUser, outletId: string) {
  const staffId = await resolveStaffIdForOutletClock(app, user, outletId);

  const open = await app.prisma.staffTimeClock.findFirst({
    where: { outletId, staffId, clockOutAt: null },
    orderBy: { clockInAt: "desc" },
  });
  if (!open) throw new NotFoundError("Not clocked in");

  const closed = await app.prisma.staffTimeClock.update({
    where: { id: open.id },
    data: { clockOutAt: new Date() },
    select: { id: true, clockInAt: true, clockOutAt: true },
  });

  emitTimeClock(outletId, "TIME_CLOCK_OUT", {
    staff_id: staffId,
    clock_out_at: closed.clockOutAt!.toISOString(),
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "time_clock",
    action: "clock_out",
    entityId: closed.id,
  });

  return {
    id: closed.id,
    clock_in_at: closed.clockInAt.toISOString(),
    clock_out_at: closed.clockOutAt!.toISOString(),
  };
}

export type TimeClockFloorRow = {
  staff_id: string;
  staff_name: string | null;
  clock_in_at: string;
  entry_id: string;
};

/** Managers / owners: who is currently clocked in at this outlet. */
export async function listClockedInAtOutlet(app: FastifyInstance, outletId: string): Promise<TimeClockFloorRow[]> {
  const rows = await app.prisma.staffTimeClock.findMany({
    where: { outletId, clockOutAt: null },
    orderBy: { clockInAt: "asc" },
    include: { staff: { select: { fullName: true } } },
  });

  return rows.map((r) => ({
    staff_id: r.staffId,
    staff_name: r.staff.fullName,
    clock_in_at: r.clockInAt.toISOString(),
    entry_id: r.id,
  }));
}
