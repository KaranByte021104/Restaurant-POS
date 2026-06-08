import type { OrderType, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { getDateRangeWhere, outletLocalTodayIso, parseReportDateRange } from "../utils/dateRange.js";

const SETTLED: PaymentStatus[] = ["paid", "completed"];

export type ReceiptsListQuery = {
  page?: number;
  pageSize?: number;
  dateFrom?: string | null;
  dateTo?: string | null;
  billNumber?: string | null;
  channelMode?: string | null;
  paymentMode?: string | null;
};

function parseOrderType(raw: string | undefined): OrderType | undefined {
  if (!raw) return undefined;
  if (raw === "dine_in" || raw === "takeaway" || raw === "delivery") return raw;
  throw new ValidationError(`Invalid channelMode: ${raw}`);
}

function parsePaymentMethod(raw: string | undefined): PaymentMethod | undefined {
  if (!raw) return undefined;
  const allowed: PaymentMethod[] = [
    "cash",
    "card",
    "upi",
    "wallet",
    "bnpl",
    "voucher",
    "custom",
  ];
  if (allowed.includes(raw as PaymentMethod)) return raw as PaymentMethod;
  throw new ValidationError(`Invalid paymentMode: ${raw}`);
}

function paymentModesLabel(
  payments: { method: PaymentMethod; isTip: boolean; status: PaymentStatus }[],
): string {
  const modes = payments
    .filter((p) => !p.isTip && SETTLED.includes(p.status))
    .map((p) => p.method);
  return [...new Set(modes)].join(", ");
}

export async function listReceipts(
  app: FastifyInstance,
  user: JwtUser,
  q: ReceiptsListQuery,
  outletTimezone?: string | null,
) {
  const outletId = requireOutletId(user);
  const page = Math.max(1, q.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, q.pageSize ?? 20));
  const skip = (page - 1) * pageSize;

  const where: Prisma.OrderWhereInput = {
    outletId,
    isActive: true,
    status: { in: ["billed", "completed"] },
  };

  if (q.dateFrom || q.dateTo) {
    if (!outletTimezone?.trim()) {
      throw new ValidationError("Outlet timezone is required to filter receipts by date");
    }
    const df = (q.dateFrom ?? "").trim() || outletLocalTodayIso(outletTimezone);
    const dt = (q.dateTo ?? "").trim() || (q.dateFrom ?? "").trim() || outletLocalTodayIso(outletTimezone);
    const bounds = parseReportDateRange(df, dt, outletTimezone);
    const rangeWhere = getDateRangeWhere(bounds, "billedAt");
    where.billedAt = rangeWhere.billedAt;
  }

  if (q.billNumber?.trim()) {
    where.gstInvoiceNumber = { contains: q.billNumber.trim(), mode: "insensitive" };
  }

  const ot = parseOrderType(q.channelMode ?? undefined);
  if (ot) where.orderType = ot;

  const pm = parsePaymentMethod(q.paymentMode ?? undefined);
  if (pm) {
    where.payments = {
      some: {
        isActive: true,
        isTip: false,
        method: pm,
        status: { in: SETTLED },
      },
    };
  }

  const [total, rows] = await app.prisma.$transaction([
    app.prisma.order.count({ where }),
    app.prisma.order.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: { billedAt: "desc" },
      include: {
        customer: { select: { phone: true } },
        payments: { where: { isActive: true } },
      },
    }),
  ]);

  const items = rows.map((o) => ({
    id: o.id,
    billNumber: o.gstInvoiceNumber,
    createdAt: o.createdAt.toISOString(),
    billedAt: o.billedAt?.toISOString() ?? null,
    serviceMode: o.orderType,
    customerMobile: o.customer?.phone ?? null,
    paymentModes: paymentModesLabel(o.payments),
    totalAmount: Number(o.grandTotal),
    status: o.status,
  }));

  return {
    page,
    pageSize,
    total,
    items,
  };
}
