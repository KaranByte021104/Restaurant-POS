import type { FastifyInstance, JwtUser } from "fastify";
import { Prisma } from "@prisma/client";
import { parse, differenceInCalendarDays } from "date-fns";
import { NotFoundError, ValidationError, ConflictError, ForbiddenError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service.js";
import { reportToCsv } from "../utils/reportExport.js";
import { adjustLoyaltyPoints, redeemLoyaltyPoints } from "./loyalty.service.js";
import { getOutletPreferences } from "./preferences.service.js";
import { getMerchantLoyaltyTierConfig } from "./loyalty-tier-config.service.js";

const PAGE_SIZE_DEFAULT = 20;

function toYmd(v: Date | null | undefined) {
  return v ? v.toISOString().slice(0, 10) : null;
}

function dateFromYmd(v?: string) {
  if (!v) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ValidationError("Date must be YYYY-MM-DD");
  return new Date(`${v}T00:00:00.000Z`);
}

async function customerSummary(app: FastifyInstance, customerId: string) {
  const [agg, row] = await Promise.all([
    app.prisma.order.aggregate({
      where: { customerId, isActive: true, status: "completed" },
      _sum: { grandTotal: true },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    app.prisma.customer.findUnique({
      where: { id: customerId },
      select: { loyaltyTier: true, loyaltyPoints: true, noShowCount: true, createdAt: true, fullName: true, phone: true, email: true },
    }),
  ]);
  return {
    id: customerId,
    name: row?.fullName ?? "—",
    mobile: row?.phone ?? "",
    email: row?.email ?? null,
    loyaltyTier: row?.loyaltyTier ?? "Bronze",
    loyaltyPoints: row?.loyaltyPoints ?? 0,
    totalSpend: Number(agg._sum.grandTotal ?? 0),
    totalOrders: agg._count._all,
    lastSeenAt: agg._max.updatedAt?.toISOString() ?? null,
    noShowCount: row?.noShowCount ?? 0,
    createdAt: row?.createdAt.toISOString() ?? null,
  };
}

export async function listCustomers(
  app: FastifyInstance,
  user: JwtUser,
  query: {
    q?: string;
    loyaltyTier?: string;
    dateFrom?: string;
    dateTo?: string;
    minSpend?: number;
    maxSpend?: number;
    sort?: "totalSpend" | "totalOrders" | "lastSeenAt" | "createdAt";
    page?: number;
    pageSize?: number;
    includeLoyalty?: boolean;
  },
) {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? PAGE_SIZE_DEFAULT));
  const dateFrom = dateFromYmd(query.dateFrom);
  const dateTo = dateFromYmd(query.dateTo);

  const prefs = user.outlet_id ? await getOutletPreferences(app, user.outlet_id) : null;
  const loyaltyEnabled = Boolean(prefs?.loyaltyEnabled ?? true);
  const includeLoyalty = (query.includeLoyalty ?? loyaltyEnabled) && loyaltyEnabled;
  const tierRows = includeLoyalty ? await getMerchantLoyaltyTierConfig(app, user.merchant_id) : [];
  const tierColors = includeLoyalty ? new Map(tierRows.map((t) => [t.tierName, t.colorHex])) : new Map<string, string | null>();
  const tiersDesc = includeLoyalty ? [...tierRows].sort((a, b) => b.tierOrder - a.tierOrder) : [];

  const where: Prisma.CustomerWhereInput = {
    merchantId: user.merchant_id,
    isActive: true,
    ...(query.loyaltyTier ? { loyaltyTier: query.loyaltyTier } : {}),
    ...(dateFrom || dateTo
      ? { createdAt: { ...(dateFrom ? { gte: dateFrom } : {}), ...(dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}) } }
      : {}),
    ...(query.q
      ? {
          OR: [
            { fullName: { contains: query.q, mode: "insensitive" } },
            { phone: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    app.prisma.customer.count({ where }),
    app.prisma.customer.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        loyaltyTier: true,
        loyaltyPoints: true,
        noShowCount: true,
        createdAt: true,
      },
    }),
  ]);

  const pendingTierUpdates: Array<{ id: string; tier: string }> = [];
  const withMetrics = await Promise.all(
    rows.map(async (r) => {
      const agg = await app.prisma.order.aggregate({
        where: { customerId: r.id, isActive: true, status: "completed" },
        _sum: { grandTotal: true },
        _count: { _all: true },
        _max: { updatedAt: true },
      });
      const totalSpend = Number(agg._sum.grandTotal ?? 0);
      const computedTier =
        includeLoyalty
          ? tiersDesc.find((t) => totalSpend >= t.minSpend)?.tierName ?? r.loyaltyTier
          : undefined;
      if (includeLoyalty && computedTier && computedTier !== r.loyaltyTier) {
        pendingTierUpdates.push({ id: r.id, tier: computedTier });
      }
      return {
        id: r.id,
        name: r.fullName,
        mobile: r.phone,
        email: r.email,
        ...(includeLoyalty
          ? {
              loyaltyTier: computedTier ?? r.loyaltyTier,
              loyaltyPoints: r.loyaltyPoints,
              loyaltyTierColor: tierColors.get(computedTier ?? r.loyaltyTier) ?? null,
            }
          : {}),
        totalSpend,
        totalOrders: agg._count._all,
        lastSeenAt: agg._max.updatedAt?.toISOString() ?? null,
        noShowCount: r.noShowCount,
        createdAt: r.createdAt.toISOString(),
      };
    }),
  );

  if (pendingTierUpdates.length > 0) {
    await app.prisma.$transaction(
      pendingTierUpdates.map((u) =>
        app.prisma.customer.update({
          where: { id: u.id },
          data: { loyaltyTier: u.tier },
        }),
      ),
    );
  }

  const spendFiltered = withMetrics.filter((r) => {
    if (query.minSpend != null && r.totalSpend < query.minSpend) return false;
    if (query.maxSpend != null && r.totalSpend > query.maxSpend) return false;
    return true;
  });

  const sort = query.sort ?? "lastSeenAt";
  spendFiltered.sort((a, b) => {
    if (sort === "totalSpend") return b.totalSpend - a.totalSpend;
    if (sort === "totalOrders") return b.totalOrders - a.totalOrders;
    if (sort === "createdAt") return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    return (b.lastSeenAt ?? "").localeCompare(a.lastSeenAt ?? "");
  });

  return {
    data: spendFiltered,
    page,
    pageSize,
    total,
  };
}

export async function createCustomer(
  app: FastifyInstance,
  user: JwtUser,
  body: { name: string; mobile: string; email?: string | null; birthday?: string | null; anniversary?: string | null; address?: string | null },
) {
  const mobile = body.mobile.trim();
  if (!/^[6-9]\d{9}$/.test(mobile)) throw new ValidationError("mobile must be a valid 10-digit Indian mobile number.");
  const dup = await app.prisma.customer.findFirst({
    where: { merchantId: user.merchant_id, phone: mobile, isActive: true },
    select: { id: true },
  });
  if (dup) throw new ConflictError("Customer with this mobile already exists.");

  const row = await app.prisma.customer.create({
    data: {
      merchantId: user.merchant_id,
      fullName: body.name.trim(),
      phone: mobile,
      email: body.email?.trim() || null,
      dob: body.birthday ? parse(body.birthday, "yyyy-MM-dd", new Date()) : null,
      anniversary: body.anniversary ? parse(body.anniversary, "yyyy-MM-dd", new Date()) : null,
      address: body.address?.trim() || null,
      loyaltyTier: "Bronze",
      loyaltyPoints: 0,
      totalSpend: new Prisma.Decimal(0),
      totalOrders: 0,
    },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "customers",
    action: "customer_created",
    entityId: row.id,
    metadata: { name: row.fullName, mobile: row.phone },
  });

  return customerSummary(app, row.id);
}

export async function getCustomerDetail(app: FastifyInstance, user: JwtUser, id: string) {
  const cacheKey = `customer:detail:${id}`;
  const cached = await app.redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const row = await app.prisma.customer.findFirst({
    where: { id, merchantId: user.merchant_id, isActive: true },
  });
  if (!row) throw new NotFoundError("Customer not found");
  const prefs = user.outlet_id ? await getOutletPreferences(app, user.outlet_id) : null;
  const loyaltyEnabled = Boolean(prefs?.loyaltyEnabled ?? true);
  const tiers = loyaltyEnabled ? await getMerchantLoyaltyTierConfig(app, user.merchant_id) : [];

  const [orders, reservations, loyaltyTransactions, agg, orderItems] = await Promise.all([
    app.prisma.order.findMany({
      where: { customerId: id, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, orderNo: true, status: true, grandTotal: true, createdAt: true },
    }),
    app.prisma.reservation.findMany({
      where: { customerId: id, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, reservationDate: true, reservationTime: true, status: true, partySize: true },
    }),
    app.prisma.loyaltyTransaction.findMany({
      where: { customerId: id, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    app.prisma.order.aggregate({
      where: { customerId: id, status: "completed", isActive: true },
      _sum: { grandTotal: true },
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    app.prisma.orderItem.findMany({
      where: { order: { customerId: id, isActive: true } },
      select: { quantity: true, menuItemId: true, menuItem: { select: { name: true } } },
    }),
  ]);

  const itemQty = new Map<string, { name: string; qty: number }>();
  for (const oi of orderItems) {
    const cur = itemQty.get(oi.menuItemId) ?? { name: oi.menuItem.name, qty: 0 };
    cur.qty += oi.quantity;
    itemQty.set(oi.menuItemId, cur);
  }
  const favouriteItem = [...itemQty.values()].sort((a, b) => b.qty - a.qty)[0] ?? null;
  const counterSpend = Number(row.totalSpend ?? 0);
  const counterOrders = Number(row.totalOrders ?? 0);
  const aggSpend = Number(agg._sum.grandTotal ?? 0);
  const aggOrders = agg._count._all;
  // Backfill-safe: prefer denormalized counters, but do not show lower values than observed completed orders.
  const totalSpend = Math.max(counterSpend, aggSpend);
  const totalOrders = Math.max(counterOrders, aggOrders);
  const lastSeen = row.lastSeenAt ?? agg._max.updatedAt ?? null;
  const daysSinceLastVisit = lastSeen ? differenceInCalendarDays(new Date(), lastSeen) : null;
  const sortedTiers = [...tiers].sort((a, b) => a.tierOrder - b.tierOrder);
  const computedTierName =
    loyaltyEnabled && sortedTiers.length > 0
      ? [...sortedTiers].sort((a, b) => b.tierOrder - a.tierOrder).find((t) => totalSpend >= t.minSpend)?.tierName
      : undefined;
  const effectiveTierName = computedTierName ?? row.loyaltyTier;
  if (loyaltyEnabled && computedTierName && computedTierName !== row.loyaltyTier) {
    await app.prisma.customer.update({
      where: { id: row.id },
      data: { loyaltyTier: computedTierName },
    });
  }
  const currentTier = loyaltyEnabled
    ? sortedTiers.find((t) => t.tierName === effectiveTierName) ?? sortedTiers[0] ?? null
    : null;
  const nextTier = currentTier
    ? sortedTiers.find((t) => t.tierOrder === currentTier.tierOrder + 1) ?? null
    : null;
  const tierProgressPercent =
    loyaltyEnabled && currentTier
      ? nextTier
        ? Math.max(
            0,
            Math.min(
              100,
              ((totalSpend - currentTier.minSpend) / Math.max(0.01, nextTier.minSpend - currentTier.minSpend)) * 100,
            ),
          )
        : 100
      : undefined;
  const spendToNextTier =
    loyaltyEnabled && currentTier
      ? nextTier
        ? Math.max(0, Number((nextTier.minSpend - totalSpend).toFixed(2)))
        : 0
      : undefined;

  const out = {
    id: row.id,
    name: row.fullName,
    mobile: row.phone,
    email: row.email,
    birthday: toYmd(row.dob),
    anniversary: toYmd(row.anniversary),
    address: row.address,
    ...(loyaltyEnabled
      ? {
          loyaltyTier: effectiveTierName,
          loyaltyPoints: row.loyaltyPoints,
          currentTier,
          nextTier,
          tierProgressPercent,
          spendToNextTier,
        }
      : {}),
    totalSpend,
    totalOrders,
    lastSeenAt: lastSeen?.toISOString() ?? null,
    noShowCount: row.noShowCount,
    lifetimeValue: totalSpend,
    averageOrderValue: totalOrders > 0 ? Number((totalSpend / totalOrders).toFixed(2)) : 0,
    daysSinceLastVisit,
    favouriteItem,
    recentOrders: orders.map((o) => ({ ...o, grandTotal: Number(o.grandTotal), createdAt: o.createdAt.toISOString() })),
    recentReservations: reservations.map((r) => ({
      ...r,
      reservationDate: toYmd(r.reservationDate),
    })),
    ...(loyaltyEnabled
      ? {
          loyaltyTransactions: loyaltyTransactions.map((t) => ({
            id: t.id,
            transactionType: t.transactionType,
            points: t.points,
            description: t.description,
            createdAt: t.createdAt.toISOString(),
            orderId: t.orderId,
          })),
        }
      : {}),
  };

  await app.redis.set(cacheKey, JSON.stringify(out), "EX", 5 * 60);
  return out;
}

export async function patchCustomer(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  patch: { name?: string; email?: string | null; birthday?: string | null; anniversary?: string | null; address?: string | null },
) {
  const existing = await app.prisma.customer.findFirst({
    where: { id, merchantId: user.merchant_id, isActive: true },
  });
  if (!existing) throw new NotFoundError("Customer not found");

  const row = await app.prisma.customer.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { fullName: patch.name.trim() } : {}),
      ...(patch.email !== undefined ? { email: patch.email?.trim() || null } : {}),
      ...(patch.address !== undefined ? { address: patch.address?.trim() || null } : {}),
      ...(patch.birthday !== undefined ? { dob: patch.birthday ? parse(patch.birthday, "yyyy-MM-dd", new Date()) : null } : {}),
      ...(patch.anniversary !== undefined
        ? { anniversary: patch.anniversary ? parse(patch.anniversary, "yyyy-MM-dd", new Date()) : null }
        : {}),
    },
  });
  await app.redis.del(`customer:detail:${id}`);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "customers",
    action: "customer_updated",
    entityId: id,
  });
  return customerSummary(app, row.id);
}

export async function searchCustomers(app: FastifyInstance, user: JwtUser, q: string) {
  const prefs = user.outlet_id ? await getOutletPreferences(app, user.outlet_id) : null;
  const includeLoyalty = Boolean(prefs?.loyaltyEnabled ?? true);
  const tierColors = includeLoyalty
    ? new Map(
        (await getMerchantLoyaltyTierConfig(app, user.merchant_id)).map((t) => [t.tierName, t.colorHex]),
      )
    : new Map<string, string | null>();
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const cacheKey = `customer:search:${user.merchant_id}:${includeLoyalty ? "with-loyalty" : "without-loyalty"}:${query}`;
  const cached = await app.redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const rows = await app.prisma.customer.findMany({
    where: {
      merchantId: user.merchant_id,
      isActive: true,
      OR: [{ phone: { contains: query } }, { fullName: { contains: q.trim(), mode: "insensitive" } }],
    },
    take: 5,
    orderBy: { createdAt: "desc" },
    select: { id: true, fullName: true, phone: true, loyaltyPoints: true, loyaltyTier: true },
  });
  const out = rows.map((r) => ({
    id: r.id,
    name: r.fullName,
    mobile: r.phone,
    ...(includeLoyalty
      ? {
          loyaltyPoints: r.loyaltyPoints,
          loyaltyTier: r.loyaltyTier,
          loyaltyTierColor: tierColors.get(r.loyaltyTier) ?? null,
        }
      : {}),
  }));
  await app.redis.set(cacheKey, JSON.stringify(out), "EX", 30);
  return out;
}

export async function exportCustomersCsv(
  app: FastifyInstance,
  user: JwtUser,
  query: {
    q?: string;
    loyaltyTier?: string;
    dateFrom?: string;
    dateTo?: string;
    minSpend?: number;
    maxSpend?: number;
    sort?: "totalSpend" | "totalOrders" | "lastSeenAt" | "createdAt";
  },
) {
  const list = await listCustomers(app, user, { ...query, page: 1, pageSize: 10_000 });
  return reportToCsv(
    ["Name", "Mobile", "Email", "Tier", "Points", "Total Spend", "Total Orders", "Last Seen", "No-Show Count"],
    list.data.map((r) => [
      r.name,
      r.mobile,
      r.email ?? "",
      r.loyaltyTier,
      r.loyaltyPoints,
      r.totalSpend,
      r.totalOrders,
      r.lastSeenAt ?? "",
      r.noShowCount,
    ]),
  );
}

export async function redeemCustomerLoyalty(
  app: FastifyInstance,
  user: JwtUser,
  customerId: string,
  body: { orderId: string; pointsToRedeem: number },
) {
  const outletId = user.outlet_id;
  if (!outletId) throw new ValidationError("Outlet context is required.");
  const prefs = await getOutletPreferences(app, outletId);
  if (!prefs?.loyaltyEnabled) throw new ForbiddenError("Loyalty programme is not enabled for this outlet.");
  return redeemLoyaltyPoints(app, {
    customerId,
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    orderId: body.orderId,
    pointsToRedeem: body.pointsToRedeem,
    outletId,
  });
}

export async function adjustCustomerLoyalty(
  app: FastifyInstance,
  user: JwtUser,
  customerId: string,
  body: { points: number; reason: string },
) {
  const outletId = user.outlet_id;
  if (!outletId) throw new ValidationError("Outlet context is required.");
  const prefs = await getOutletPreferences(app, outletId);
  if (!prefs?.loyaltyEnabled) throw new ForbiddenError("Loyalty programme is not enabled for this outlet.");
  await adjustLoyaltyPoints(app, {
    customerId,
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    points: body.points,
    reason: body.reason,
  });
  return customerSummary(app, customerId);
}
