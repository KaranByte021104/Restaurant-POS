import type { Prisma } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ForbiddenError } from "../utils/errors.js";

function optionalParsedDate(raw?: string): Date | undefined {
  if (!raw?.trim()) return undefined;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export type AuditLogListQuery = {
  page?: number;
  pageSize?: number;
  eventType?: string;
  staffId?: string;
  entityType?: string;
  entityId?: string;
  dateFrom?: string;
  dateTo?: string;
};

function parseMetadata(meta: unknown): { beforeValue: unknown; afterValue: unknown } {
  if (!meta || typeof meta !== "object") return { beforeValue: null, afterValue: null };
  const o = meta as Record<string, unknown>;
  return {
    beforeValue: o.before_value ?? o.beforeValue ?? null,
    afterValue: o.after_value ?? o.afterValue ?? null,
  };
}

export async function listAuditLogsForOwner(
  app: FastifyInstance,
  user: JwtUser,
  q: AuditLogListQuery,
): Promise<{
  page: number;
  pageSize: number;
  total: number;
  items: Array<{
    id: string;
    createdAt: string;
    module: string;
    action: string;
    entityId: string | null;
    actorId: string | null;
    actorName: string | null;
    outletName: string | null;
    beforeValue: unknown;
    afterValue: unknown;
    metadata: unknown;
    ipAddress: string | null;
    userAgent: string | null;
  }>;
}> {
  if (user.role !== "owner") throw new ForbiddenError("Owner access only");

  const page = Math.min(Math.max(q.page ?? 1, 1), 10_000);
  const pageSize = Math.min(Math.max(q.pageSize ?? 50, 1), 200);
  const skip = (page - 1) * pageSize;

  const where: Prisma.AuditLogWhereInput = {
    merchantId: user.merchant_id,
    isActive: true,
  };

  if (q.staffId) where.actorId = q.staffId;
  if (q.entityType) where.module = q.entityType;
  if (q.entityId) where.entityId = q.entityId;

  if (q.eventType?.trim()) {
    const t = q.eventType.trim();
    where.OR = [
      { action: { contains: t, mode: "insensitive" } },
      { module: { contains: t, mode: "insensitive" } },
    ];
  }

  const dateFrom = optionalParsedDate(q.dateFrom);
  const dateTo = optionalParsedDate(q.dateTo);
  if (dateFrom || dateTo) {
    where.createdAt = {};
    if (dateFrom) (where.createdAt as Prisma.DateTimeFilter).gte = dateFrom;
    if (dateTo) (where.createdAt as Prisma.DateTimeFilter).lte = dateTo;
  }

  const [total, rows] = await Promise.all([
    app.prisma.auditLog.count({ where }),
    app.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }),
  ]);

  const actorIds = [...new Set(rows.map((r) => r.actorId).filter(Boolean))] as string[];
  const staffRows =
    actorIds.length > 0 ?
      await app.prisma.staff.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, fullName: true, outletId: true },
      })
    : [];
  const staffById = new Map(staffRows.map((s) => [s.id, s]));

  const outletIds = [...new Set(staffRows.map((s) => s.outletId).filter(Boolean))] as string[];
  const outlets =
    outletIds.length > 0 ?
      await app.prisma.outlet.findMany({
        where: { id: { in: outletIds } },
        select: { id: true, name: true },
      })
    : [];
  const outletById = new Map(outlets.map((o) => [o.id, o.name]));

  const items = rows.map((r) => {
    const staff = r.actorId ? staffById.get(r.actorId) : undefined;
    const outletName =
      staff?.outletId ? (outletById.get(staff.outletId) ?? null) : null;
    const { beforeValue, afterValue } = parseMetadata(r.metadata);
    return {
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      module: r.module,
      action: r.action,
      entityId: r.entityId,
      actorId: r.actorId,
      actorName: staff?.fullName ?? null,
      outletName,
      beforeValue,
      afterValue,
      metadata: r.metadata,
      ipAddress: r.ipAddress,
      userAgent: r.userAgent,
    };
  });

  return { page, pageSize, total, items };
}
