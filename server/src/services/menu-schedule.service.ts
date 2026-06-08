import type { FastifyInstance, JwtUser } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { invalidateMenuCaches } from "./menu-cache.service";
import { emitMenuUpdated } from "./menu-socket.service";

export async function listItemSchedules(app: FastifyInstance, user: JwtUser, itemId: string) {
  const outletId = requireOutletId(user);

  const item = await app.prisma.menuItem.findFirst({ where: { id: itemId, outletId, isActive: true } });
  if (!item) throw new NotFoundError("Menu item not found");

  const rows = await app.prisma.itemSchedule.findMany({
    where: { itemId, isActive: true },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
  });

  return rows.map((s) => ({
    id: s.id,
    dayOfWeek: s.dayOfWeek,
    startTime: s.startTime,
    endTime: s.endTime,
    isActive: s.isActive,
  }));
}

/** Sprint: one API row may expand to multiple DB rows (one per day). */
export async function createItemSchedules(
  app: FastifyInstance,
  user: JwtUser,
  itemId: string,
  input: { daysOfWeek: number[]; startTime: string; endTime: string; isActive?: boolean },
) {
  const outletId = requireOutletId(user);

  const item = await app.prisma.menuItem.findFirst({ where: { id: itemId, outletId, isActive: true } });
  if (!item) throw new NotFoundError("Menu item not found");

  for (const d of input.daysOfWeek) {
    if (d < 0 || d > 6) throw new ValidationError("daysOfWeek values must be 0–6 (Sunday–Saturday)");
  }

  const created = await app.prisma.$transaction(
    input.daysOfWeek.map((dayOfWeek) =>
      app.prisma.itemSchedule.create({
        data: {
          itemId,
          dayOfWeek,
          startTime: input.startTime,
          endTime: input.endTime,
          isActive: input.isActive ?? true,
        },
      }),
    ),
  );

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  return {
    ids: created.map((c) => c.id),
  };
}

export async function updateItemSchedule(
  app: FastifyInstance,
  user: JwtUser,
  itemId: string,
  scheduleId: string,
  patch: Partial<{ dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }>,
) {
  const outletId = requireOutletId(user);

  const item = await app.prisma.menuItem.findFirst({ where: { id: itemId, outletId, isActive: true } });
  if (!item) throw new NotFoundError("Menu item not found");

  const row = await app.prisma.itemSchedule.findFirst({ where: { id: scheduleId, itemId } });
  if (!row) throw new NotFoundError("Schedule not found");

  if (patch.dayOfWeek !== undefined && (patch.dayOfWeek < 0 || patch.dayOfWeek > 6)) {
    throw new ValidationError("dayOfWeek must be 0–6");
  }

  await app.prisma.itemSchedule.update({
    where: { id: scheduleId },
    data: {
      ...(patch.dayOfWeek !== undefined ? { dayOfWeek: patch.dayOfWeek } : {}),
      ...(patch.startTime !== undefined ? { startTime: patch.startTime } : {}),
      ...(patch.endTime !== undefined ? { endTime: patch.endTime } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
    },
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);
  return { success: true };
}

export async function deleteItemSchedule(app: FastifyInstance, user: JwtUser, itemId: string, scheduleId: string) {
  const outletId = requireOutletId(user);

  const item = await app.prisma.menuItem.findFirst({ where: { id: itemId, outletId, isActive: true } });
  if (!item) throw new NotFoundError("Menu item not found");

  const row = await app.prisma.itemSchedule.findFirst({ where: { id: scheduleId, itemId } });
  if (!row) throw new NotFoundError("Schedule not found");

  await app.prisma.itemSchedule.delete({ where: { id: scheduleId } });
  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);
  return { success: true };
}
