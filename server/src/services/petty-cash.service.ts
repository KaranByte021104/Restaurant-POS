import type { FastifyInstance } from "fastify";
import { NotFoundError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { notifyOwnerDashboardSummary } from "./owner-dashboard-hooks.service.js";

function csvEscape(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function createPettyCash(
  app: FastifyInstance,
  outletId: string,
  merchantId: string,
  staffId: string,
  body: {
    amount: number;
    category: string;
    description: string;
    receiptReference?: string | null;
  },
) {
  const payer = await app.prisma.staff.findFirst({
    where: { id: staffId, merchantId, isActive: true },
  });
  if (!payer) throw new NotFoundError("Staff not found");

  const row = await app.prisma.pettyCash.create({
    data: {
      outletId,
      amount: body.amount,
      category: body.category.trim(),
      description: body.description.trim(),
      paidBy: staffId,
      receiptReference: body.receiptReference?.trim() || null,
    },
  });

  await writeAuditLog(app, {
    merchantId,
    actorId: staffId,
    module: "inventory",
    action: "petty_cash_recorded",
    entityId: row.id,
    metadata: {
      amount: body.amount,
      category: row.category,
      description: row.description,
    },
  });

  // Keep owner dashboard summary/expense cards in sync with petty-cash writes.
  await notifyOwnerDashboardSummary(app, merchantId, outletId);

  return { id: row.id, recordedAt: row.recordedAt.toISOString() };
}

export async function listPettyCash(
  app: FastifyInstance,
  outletId: string,
  query: {
    category?: string | null;
    dateFrom?: string | null;
    dateTo?: string | null;
    page?: number;
    pageSize?: number;
  },
) {
  const page = query.page ?? 1;
  const pageSize = Math.min(query.pageSize ?? 20, 100);
  const where = {
    outletId,
    isActive: true,
    ...(query.category?.trim() ? { category: query.category.trim() } : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          recordedAt: {
            ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
            ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
          },
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    app.prisma.pettyCash.count({ where }),
    app.prisma.pettyCash.findMany({
      where,
      orderBy: { recordedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { payer: { select: { fullName: true } } },
    }),
  ]);

  return {
    page,
    pageSize,
    total,
    items: rows.map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      category: r.category,
      description: r.description,
      paidBy: r.paidBy,
      paidByName: r.payer.fullName,
      receiptReference: r.receiptReference,
      recordedAt: r.recordedAt.toISOString(),
    })),
  };
}

export async function* iteratePettyCashCsv(
  app: FastifyInstance,
  outletId: string,
  filters: { category?: string | null; dateFrom?: string | null; dateTo?: string | null },
): AsyncGenerator<string> {
  const where = {
    outletId,
    isActive: true,
    ...(filters.category?.trim() ? { category: filters.category.trim() } : {}),
    ...(filters.dateFrom || filters.dateTo
      ? {
          recordedAt: {
            ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
            ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
          },
        }
      : {}),
  };

  yield "id,recordedAt,amount,category,description,paidBy,paidByName,receiptReference\n";

  const rows = await app.prisma.pettyCash.findMany({
    where,
    orderBy: { recordedAt: "desc" },
    take: 10_000,
    include: { payer: { select: { fullName: true } } },
  });

  for (const r of rows) {
    yield [
      csvEscape(r.id),
      csvEscape(r.recordedAt.toISOString()),
      csvEscape(String(r.amount)),
      csvEscape(r.category),
      csvEscape(r.description),
      csvEscape(r.paidBy),
      csvEscape(r.payer.fullName ?? ""),
      csvEscape(r.receiptReference ?? ""),
    ].join(",");
    yield "\n";
  }
}

export async function listPettyCashCategories(app: FastifyInstance, outletId: string) {
  const rows = await app.prisma.pettyCash.groupBy({
    by: ["category"],
    where: { outletId, isActive: true },
    orderBy: { category: "asc" },
  });
  return { categories: rows.map((r) => r.category) };
}
