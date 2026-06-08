import type {
  FastifyInstance,
  JwtUser,
} from "fastify";
import type { Prisma, ReservationStatus } from "@prisma/client";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service.js";
import { emitReservationUpdated } from "./reservation-socket.service.js";
import { setTableAvailable, setTableOccupiedWithoutOrder, setTableReserved } from "./table.service.js";
import { validateReservationTransition } from "../utils/reservationStatus.js";
import { enqueueReservationConfirmationEmail } from "../jobs/reservation-reminder.job.js";

const CACHE_TTL_SECONDS = 5 * 60;
const ACTIVE_STATUSES: ReservationStatus[] = ["pending", "confirmed", "arrived", "seated", "completed"];

type ReservationWithRefs = Prisma.ReservationGetPayload<{
  include: {
    table: { select: { id: true; name: true; seats: true; status: true; posX: true; posY: true; shape: true } };
    customer: { select: { id: true; fullName: true; phone: true } };
  };
}>;

function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":");
  const hh = Number(h);
  const mm = Number(m);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    throw new ValidationError("Invalid time format. Use HH:mm.");
  }
  return hh * 60 + mm;
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseDateYmd(dateStr: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new ValidationError("date must be YYYY-MM-DD");
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new ValidationError("Invalid date.");
  return d;
}

function reservationEpoch(date: Date, time: string): number {
  return new Date(`${ymd(date)}T${time}:00`).getTime();
}

function overlaps(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && endA > startB;
}

function reservationsCacheKey(outletId: string, date: string): string {
  return `reservations:${outletId}:${date}`;
}

async function invalidateReservationCache(app: FastifyInstance, outletId: string, date: Date): Promise<void> {
  await app.redis.del(reservationsCacheKey(outletId, ymd(date)));
}

async function assertCustomerBelongsToMerchant(
  app: FastifyInstance,
  merchantId: string,
  customerId: string,
): Promise<void> {
  const customer = await app.prisma.customer.findFirst({
    where: { id: customerId, merchantId, isActive: true },
    select: { id: true },
  });
  if (!customer) throw new ValidationError("Customer does not belong to this merchant.");
}

async function assertReservationInsideOperatingHours(
  app: FastifyInstance,
  outletId: string,
  date: Date,
  reservationTime: string,
  slotDurationMinutes: number,
): Promise<void> {
  const hours = await getOperatingHoursForDate(app, outletId, date);
  if (!hours || hours.isClosed) {
    throw new ValidationError("Outlet is closed for that date.");
  }
  const start = hmToMinutes(reservationTime);
  const open = hmToMinutes(hours.openTime);
  const close = hmToMinutes(hours.closeTime);
  if (start < open || start + slotDurationMinutes > close) {
    throw new ValidationError("Reservation time is outside outlet operating hours.");
  }
}

function dayOfWeekCandidates(date: Date): number[] {
  const js = new Date(`${ymd(date)}T12:00:00Z`).getUTCDay(); // 0..6, Sun=0
  const plusOne = js + 1; // 1..7, Sun=1
  const monOneToSeven = ((js + 6) % 7) + 1; // 1..7, Mon=1, Sun=7
  const ordered = [plusOne, monOneToSeven, js];
  return [...new Set(ordered)];
}

async function getOperatingHoursForDate(app: FastifyInstance, outletId: string, date: Date) {
  const candidates = dayOfWeekCandidates(date);
  const rows = await app.prisma.outletOperatingHours.findMany({
    where: { outletId, dayOfWeek: { in: candidates }, isActive: true },
    select: { dayOfWeek: true, openTime: true, closeTime: true, isClosed: true },
  });
  for (const d of candidates) {
    const row = rows.find((r) => r.dayOfWeek === d);
    if (row) return row;
  }

  // Fallback for outlets where operating-hours rows were never configured.
  const pref = await app.prisma.outletPreferences.findFirst({
    where: { outletId, isActive: true },
    select: { activeDays: true },
  });
  const activeDays = (pref?.activeDays ?? []).map((x) => Number(x));
  if (activeDays.length === 0) {
    // Historical data can miss activeDays/hours; treat as open so reservations still work.
    return { dayOfWeek: candidates[0] ?? 1, openTime: "00:00", closeTime: "23:59", isClosed: false };
  }
  const isActive = candidates.some((d) => activeDays.includes(d));
  return {
    dayOfWeek: candidates[0] ?? 1,
    openTime: "00:00",
    closeTime: "23:59",
    isClosed: !isActive,
  };
}

async function assertTableAssignable(
  app: FastifyInstance,
  input: {
    outletId: string;
    tableId: string;
    date: Date;
    time: string;
    durationMinutes: number;
    partySize: number;
    excludeReservationId?: string;
  },
): Promise<void> {
  const table = await app.prisma.diningTable.findFirst({
    where: { id: input.tableId, outletId: input.outletId, isActive: true },
    select: { id: true, seats: true },
  });
  if (!table) throw new ValidationError("Table not found in this outlet.");
  if (table.seats < input.partySize) {
    throw new ValidationError("Selected table capacity is lower than party size.");
  }

  const rows = await app.prisma.reservation.findMany({
    where: {
      outletId: input.outletId,
      tableId: input.tableId,
      reservationDate: input.date,
      isActive: true,
      status: { in: ["confirmed", "arrived"] },
      ...(input.excludeReservationId ? { id: { not: input.excludeReservationId } } : {}),
    },
    select: { reservationTime: true, slotDurationMinutes: true },
  });
  const startA = reservationEpoch(input.date, input.time);
  const endA = startA + input.durationMinutes * 60_000;
  for (const row of rows) {
    const startB = reservationEpoch(input.date, row.reservationTime);
    const endB = startB + row.slotDurationMinutes * 60_000;
    if (overlaps(startA, endA, startB, endB)) {
      throw new ConflictError("Selected table has a conflicting reservation.");
    }
  }
}

function toReservationResponse(row: ReservationWithRefs) {
  const start = reservationEpoch(row.reservationDate, row.reservationTime);
  return {
    id: row.id,
    outletId: row.outletId,
    customerId: row.customerId,
    tableId: row.tableId,
    guestName: row.guestName,
    guestPhone: row.guestPhone,
    guestEmail: row.guestEmail,
    partySize: row.partySize,
    reservationDate: ymd(row.reservationDate),
    reservationTime: row.reservationTime,
    slotDurationMinutes: row.slotDurationMinutes,
    specialRequests: row.specialRequests,
    status: row.status,
    arrivedAt: row.arrivedAt?.toISOString() ?? null,
    noShowAt: row.noShowAt?.toISOString() ?? null,
    cancellationReason: row.cancellationReason,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    tableName: row.table?.name ?? null,
    tableLayout:
      row.table != null
        ? {
            tableId: row.table.id,
            tableName: row.table.name,
            status: row.table.status,
            capacity: row.table.seats,
            shape: row.table.shape,
            posX: Number(row.table.posX),
            posY: Number(row.table.posY),
          }
        : null,
    customerName: row.customer?.fullName ?? null,
    customerMobile: row.customer?.phone ?? null,
    timeUntilReservation: Math.round((start - Date.now()) / 60_000),
  };
}

async function loadReservationOrThrow(app: FastifyInstance, outletId: string, reservationId: string) {
  const row = await app.prisma.reservation.findFirst({
    where: { id: reservationId, outletId, isActive: true },
    include: {
      table: { select: { id: true, name: true, seats: true, status: true, posX: true, posY: true, shape: true } },
      customer: { select: { id: true, fullName: true, phone: true } },
    },
  });
  if (!row) throw new NotFoundError("Reservation not found");
  return row;
}

export async function listReservationsForDate(
  app: FastifyInstance,
  user: JwtUser,
  query: { date: string; status?: ReservationStatus[]; tableId?: string },
) {
  const outletId = requireOutletId(user);
  const date = parseDateYmd(query.date);
  const cacheKey = reservationsCacheKey(outletId, query.date);
  const useDefaultFilter = !query.status?.length && !query.tableId;
  if (useDefaultFilter) {
    const cached = await app.redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as unknown;
  }

  const statuses = query.status?.length ? query.status : undefined;
  const rows = await app.prisma.reservation.findMany({
    where: {
      outletId,
      reservationDate: date,
      isActive: true,
      ...(statuses
        ? { status: { in: statuses } }
        : { status: { in: ACTIVE_STATUSES.filter((s) => s !== "cancelled" && s !== "no_show") } }),
      ...(query.tableId ? { tableId: query.tableId } : {}),
    },
    orderBy: [{ reservationTime: "asc" }, { createdAt: "asc" }],
    include: {
      table: { select: { id: true, name: true, seats: true, status: true, posX: true, posY: true, shape: true } },
      customer: { select: { id: true, fullName: true, phone: true } },
    },
  });
  const payload = rows.map((r) => toReservationResponse(r));
  if (useDefaultFilter) {
    await app.redis.set(cacheKey, JSON.stringify(payload), "EX", CACHE_TTL_SECONDS);
  }
  return payload;
}

export async function createReservation(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    guestName: string;
    guestPhone: string;
    guestEmail?: string | null;
    partySize: number;
    reservationDate: string;
    reservationTime: string;
    slotDurationMinutes?: number | null;
    tableId?: string | null;
    specialRequests?: string | null;
    customerId?: string | null;
  },
) {
  const outletId = requireOutletId(user);
  const createdBy = user.staff_id;
  if (!createdBy) throw new ForbiddenError("Staff context required");

  if (!/^[6-9]\d{9}$/.test(input.guestPhone.trim())) {
    throw new ValidationError("guestPhone must be a valid Indian mobile number.");
  }
  if (!(input.partySize > 0)) throw new ValidationError("partySize must be greater than 0.");

  const date = parseDateYmd(input.reservationDate);
  const today = ymd(new Date());
  if (input.reservationDate < today) {
    throw new ValidationError("reservationDate must be today or a future date.");
  }

  const pref = await app.prisma.outletPreferences.findFirst({
    where: { outletId, isActive: true },
    select: { configJson: true },
  });
  const cfg = (pref?.configJson as Record<string, unknown> | null) ?? {};
  const defaultDuration =
    typeof cfg.defaultReservationSlotMinutes === "number" ? Number(cfg.defaultReservationSlotMinutes) : 60;
  const slotDurationMinutes = Math.max(5, Math.min(1440, Math.round(input.slotDurationMinutes ?? defaultDuration)));

  await assertReservationInsideOperatingHours(app, outletId, date, input.reservationTime, slotDurationMinutes);

  if (input.customerId) {
    await assertCustomerBelongsToMerchant(app, user.merchant_id, input.customerId);
  }
  if (input.tableId) {
    await assertTableAssignable(app, {
      outletId,
      tableId: input.tableId,
      date,
      time: input.reservationTime,
      durationMinutes: slotDurationMinutes,
      partySize: input.partySize,
    });
  }

  const row = await app.prisma.reservation.create({
    data: {
      outletId,
      customerId: input.customerId ?? null,
      tableId: input.tableId ?? null,
      guestName: input.guestName.trim(),
      guestPhone: input.guestPhone.trim(),
      guestEmail: input.guestEmail?.trim() || null,
      partySize: input.partySize,
      reservationDate: date,
      reservationTime: input.reservationTime,
      slotDurationMinutes,
      specialRequests: input.specialRequests?.trim() || null,
      status: "pending",
      createdById: createdBy,
    },
    include: {
      table: { select: { id: true, name: true, seats: true, status: true, posX: true, posY: true, shape: true } },
      customer: { select: { id: true, fullName: true, phone: true } },
    },
  });

  await invalidateReservationCache(app, outletId, date);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "reservations",
    action: "reservation_created",
    entityId: row.id,
    metadata: { status: row.status, reservationDate: ymd(row.reservationDate) },
  });
  const payload = toReservationResponse(row);
  emitReservationUpdated(outletId, payload as unknown as Record<string, unknown>);

  if (row.guestEmail) {
    await enqueueReservationConfirmationEmail(app, {
      reservationId: row.id,
      outletId,
      reason: "created",
    });
  }
  return payload;
}

export async function getReservationDetail(app: FastifyInstance, user: JwtUser, reservationId: string) {
  const outletId = requireOutletId(user);
  const row = await loadReservationOrThrow(app, outletId, reservationId);
  return toReservationResponse(row);
}

export async function patchReservation(
  app: FastifyInstance,
  user: JwtUser,
  reservationId: string,
  patch: {
    guestName?: string;
    guestPhone?: string;
    guestEmail?: string | null;
    partySize?: number;
    tableId?: string | null;
    specialRequests?: string | null;
    slotDurationMinutes?: number;
    reservationDate?: string;
    reservationTime?: string;
    status?: ReservationStatus;
    reason?: string | null;
  },
) {
  const outletId = requireOutletId(user);
  const existing = await loadReservationOrThrow(app, outletId, reservationId);

  if (patch.status) {
    return transitionReservationStatus(app, user, existing, patch.status, patch.reason ?? null);
  }

  const nextParty = patch.partySize ?? existing.partySize;
  const nextDuration = patch.slotDurationMinutes ?? existing.slotDurationMinutes;
  const nextTable = patch.tableId !== undefined ? patch.tableId : existing.tableId;
  const nextPhone = patch.guestPhone ?? existing.guestPhone;
  const nextDate = patch.reservationDate ? parseDateYmd(patch.reservationDate) : existing.reservationDate;
  const nextTime = patch.reservationTime ?? existing.reservationTime;

  if (!/^[6-9]\d{9}$/.test(nextPhone.trim())) {
    throw new ValidationError("guestPhone must be a valid Indian mobile number.");
  }
  if (!(nextParty > 0)) throw new ValidationError("partySize must be greater than 0.");
  if (!(nextDuration >= 5 && nextDuration <= 1440)) {
    throw new ValidationError("slotDurationMinutes must be between 5 and 1440.");
  }

  // Re-validate operating hours if date or time changed
  if (patch.reservationDate || patch.reservationTime) {
    await assertReservationInsideOperatingHours(app, outletId, nextDate, nextTime, nextDuration);
  }

  if (nextTable) {
    await assertTableAssignable(app, {
      outletId,
      tableId: nextTable,
      date: nextDate,
      time: nextTime,
      durationMinutes: nextDuration,
      partySize: nextParty,
      excludeReservationId: existing.id,
    });
  }

  const row = await app.prisma.reservation.update({
    where: { id: reservationId },
    data: {
      ...(patch.guestName !== undefined ? { guestName: patch.guestName.trim() } : {}),
      ...(patch.guestPhone !== undefined ? { guestPhone: patch.guestPhone.trim() } : {}),
      ...(patch.guestEmail !== undefined ? { guestEmail: patch.guestEmail?.trim() || null } : {}),
      ...(patch.partySize !== undefined ? { partySize: patch.partySize } : {}),
      ...(patch.tableId !== undefined ? { tableId: patch.tableId } : {}),
      ...(patch.specialRequests !== undefined ? { specialRequests: patch.specialRequests?.trim() || null } : {}),
      ...(patch.slotDurationMinutes !== undefined ? { slotDurationMinutes: patch.slotDurationMinutes } : {}),
      ...(patch.reservationDate !== undefined ? { reservationDate: nextDate } : {}),
      ...(patch.reservationTime !== undefined ? { reservationTime: nextTime } : {}),
    },
    include: {
      table: { select: { id: true, name: true, seats: true, status: true, posX: true, posY: true, shape: true } },
      customer: { select: { id: true, fullName: true, phone: true } },
    },
  });

  // Sprint 23: Fix stale reserved tag if tableId changes
  if (patch.tableId !== undefined && patch.tableId !== existing.tableId) {
    if (existing.tableId) {
      await setTableAvailable(app, outletId, existing.tableId);
    }
    if (patch.tableId) {
      if (existing.status === "confirmed" || existing.status === "arrived") {
        await setTableReserved(app, outletId, patch.tableId, reservationId);
      } else if (existing.status === "seated") {
        await setTableOccupiedWithoutOrder(app, outletId, patch.tableId);
      }
    }
  }
  // Invalidate cache for both old and new dates if date was changed
  await invalidateReservationCache(app, outletId, row.reservationDate);
  if (patch.reservationDate && ymd(existing.reservationDate) !== ymd(row.reservationDate)) {
    await invalidateReservationCache(app, outletId, existing.reservationDate);
  }
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "reservations",
    action: "reservation_updated",
    entityId: reservationId,
  });
  const payload = toReservationResponse(row);
  emitReservationUpdated(outletId, payload as unknown as Record<string, unknown>);
  return payload;
}

async function transitionReservationStatus(
  app: FastifyInstance,
  user: JwtUser,
  existing: ReservationWithRefs,
  nextStatus: ReservationStatus,
  reason: string | null,
) {
  validateReservationTransition(existing.status, nextStatus);
  const outletId = existing.outletId;

  if (nextStatus === "cancelled" && !reason?.trim()) {
    throw new ValidationError("Cancellation reason is required.");
  }
  if (nextStatus === "seated" && !existing.tableId) {
    throw new ValidationError("tableId is required before marking reservation as seated.");
  }

  const updated = await app.prisma.reservation.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      ...(nextStatus === "arrived" ? { arrivedAt: new Date() } : {}),
      ...(nextStatus === "no_show" ? { noShowAt: new Date() } : {}),
      ...(nextStatus === "cancelled" ? { cancellationReason: reason!.trim() } : {}),
    },
    include: {
      table: { select: { id: true, name: true, seats: true, status: true, posX: true, posY: true, shape: true } },
      customer: { select: { id: true, fullName: true, phone: true } },
    },
  });

  if (existing.tableId && nextStatus === "confirmed") {
    await setTableReserved(app, outletId, existing.tableId, existing.id);
  }
  if (existing.tableId && nextStatus === "seated") {
    // No order exists yet at this point; move table to occupied for order creation.
    await setTableOccupiedWithoutOrder(app, outletId, existing.tableId);
  }
  if (existing.tableId && (nextStatus === "cancelled" || nextStatus === "no_show" || nextStatus === "completed")) {
    await setTableAvailable(app, outletId, existing.tableId);
  }
  if (nextStatus === "no_show" && existing.customerId) {
    await app.prisma.customer.update({
      where: { id: existing.customerId },
      data: { noShowCount: { increment: 1 } },
    });
  }
  if (nextStatus === "confirmed" && updated.guestEmail) {
    await enqueueReservationConfirmationEmail(app, {
      reservationId: existing.id,
      outletId,
      reason: "confirmed",
    });
  }

  await invalidateReservationCache(app, outletId, existing.reservationDate);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "reservations",
    action: "reservation_status_transition",
    entityId: existing.id,
    metadata: { from: existing.status, to: nextStatus, reason: reason ?? null },
  });
  const payload = toReservationResponse(updated);
  emitReservationUpdated(outletId, payload as unknown as Record<string, unknown>);
  return payload;
}

export async function getReservationAvailability(
  app: FastifyInstance,
  user: JwtUser,
  input: { date: string; partySize: number; duration?: number },
) {
  const outletId = requireOutletId(user);
  if (!(input.partySize > 0)) throw new ValidationError("partySize must be greater than 0.");
  const date = parseDateYmd(input.date);

  const pref = await app.prisma.outletPreferences.findFirst({
    where: { outletId, isActive: true },
    select: { configJson: true },
  });
  const cfg = (pref?.configJson as Record<string, unknown> | null) ?? {};
  const defaultDuration =
    typeof cfg.defaultReservationSlotMinutes === "number" ? Number(cfg.defaultReservationSlotMinutes) : 60;
  const duration = Math.max(5, Math.min(1440, Math.round(input.duration ?? defaultDuration)));

  const hours = await getOperatingHoursForDate(app, outletId, date);
  if (!hours || hours.isClosed) {
    return { available: false, reason: "outlet_closed", slots: [] };
  }

  const tables = await app.prisma.diningTable.findMany({
    where: { outletId, isActive: true, seats: { gte: input.partySize } },
    select: { id: true, name: true, seats: true, status: true },
  });
  const rows = await app.prisma.reservation.findMany({
    where: {
      outletId,
      reservationDate: date,
      isActive: true,
      status: { notIn: ["cancelled", "no_show"] },
      tableId: { not: null },
    },
    select: { tableId: true, reservationTime: true, slotDurationMinutes: true },
  });
  const open = hmToMinutes(hours.openTime);
  const close = hmToMinutes(hours.closeTime);
  const now = Date.now();

  const slots: Array<{
    time: string;
    availableTables: Array<{ tableId: string; tableName: string; capacity: number }>;
  }> = [];
  for (let startMin = open; startMin + duration <= close; startMin += 15) {
    const hh = String(Math.floor(startMin / 60)).padStart(2, "0");
    const mm = String(startMin % 60).padStart(2, "0");
    const slotTime = `${hh}:${mm}`;
    const slotStart = reservationEpoch(date, slotTime);
    const slotEnd = slotStart + duration * 60_000;

    const availableTables = tables
      .filter((t) => {
        // Conservative occupied-table rule for near-term slots.
        if (t.status === "cleaning") {
          return false;
        }
        if (t.status === "occupied" && slotStart < now + defaultDuration * 60_000) {
          return false;
        }
        if (!t.id) return false;
        for (const r of rows) {
          if (r.tableId !== t.id) continue;
          const startB = reservationEpoch(date, r.reservationTime);
          const endB = startB + r.slotDurationMinutes * 60_000;
          if (overlaps(slotStart, slotEnd, startB, endB)) return false;
        }
        return true;
      })
      .map((t) => ({ tableId: t.id, tableName: t.name, capacity: t.seats }));

    slots.push({ time: slotTime, availableTables });
  }
  return { available: slots.some((s) => s.availableTables.length > 0), slots };
}

export async function getReservationCalendar(
  app: FastifyInstance,
  user: JwtUser,
  month: string,
) {
  const outletId = requireOutletId(user);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new ValidationError("month must be YYYY-MM");
  const start = new Date(`${month}-01T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) throw new ValidationError("Invalid month.");
  const nextMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));

  const rows = await app.prisma.reservation.findMany({
    where: {
      outletId,
      isActive: true,
      reservationDate: { gte: start, lt: nextMonth },
    },
    select: { reservationDate: true, status: true },
  });

  const map = new Map<string, { reservationCount: number; confirmedCount: number; pendingCount: number }>();
  const totalDays = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  for (let d = 1; d <= totalDays; d++) {
    const key = `${month}-${String(d).padStart(2, "0")}`;
    map.set(key, { reservationCount: 0, confirmedCount: 0, pendingCount: 0 });
  }
  for (const r of rows) {
    const key = ymd(r.reservationDate);
    const e = map.get(key);
    if (!e) continue;
    e.reservationCount += 1;
    if (r.status === "confirmed") e.confirmedCount += 1;
    if (r.status === "pending") e.pendingCount += 1;
  }
  return [...map.entries()].map(([date, v]) => ({ date, ...v }));
}

export async function getNoShowReport(
  app: FastifyInstance,
  user: JwtUser,
  input: { dateFrom: string; dateTo: string },
) {
  const outletId = requireOutletId(user);
  const from = parseDateYmd(input.dateFrom);
  const to = parseDateYmd(input.dateTo);
  if (from > to) throw new ValidationError("dateFrom must be <= dateTo");

  const rows = await app.prisma.reservation.findMany({
    where: {
      outletId,
      isActive: true,
      status: "no_show",
      reservationDate: { gte: from, lte: to },
    },
    orderBy: [{ reservationDate: "asc" }, { reservationTime: "asc" }],
    include: {
      customer: { select: { fullName: true } },
      table: { select: { id: true, name: true } },
    },
  });

  return rows.map((r) => ({
    guestName: r.guestName,
    guestPhone: r.guestPhone,
    reservationDate: ymd(r.reservationDate),
    reservationTime: r.reservationTime,
    partySize: r.partySize,
    tableId: r.tableId,
    tableName: r.table?.name ?? null,
    customerName: r.customer?.fullName ?? null,
  }));
}
